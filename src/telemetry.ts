import { AsyncLocalStorage } from 'node:async_hooks'
import type { ServerResponse } from 'node:http'
import { ROOT_CONTEXT, SpanKind, SpanStatusCode, trace, type Span, type Tracer } from '@opentelemetry/api'
import { AlwaysOnSampler, BasicTracerProvider, type ReadableSpan } from '@opentelemetry/sdk-trace-base'
import type { Actor, Failure, RequestFor, ResponseFor } from '../packages/contracts/index.ts'
import { digest } from './site.ts'

type Outcome = ResponseFor<'task.revise'|'revision.status'>
type Phase = NonNullable<RequestFor<'task.revise'>['phase']>|'status'|'invalid'
type Stage = 'request'|'auth'|'authorize'|'claim'|'lease'|'handoff'|'execute'|'process'|'lookup'|'settle'|'delivery'|'replay'|'response'
type Category = Failure['error']|Extract<Outcome,{ok:true}>['status']|
  'ok'|'claimed'|'returned'|'committed'|'rolled_back'|'sent'|'discarded'|'submitted'
type Source = 'generated'|'cached'|'literal'|'lookup'
export type Trace = {
  correlation:string, traceId:string, spanId:string, parentSpanId?:string,
  phase:Phase, stage:Stage, category:Category, startMs:number, elapsedMs:number, receipt?:string, call?:string, source?:Source
}
export type Sink = (event:Trace)=>unknown

// One private SDK per server. Never register a global provider, accept incoming
// trace context or serialize SDK resources, exceptions, arguments or environment.
const ms = ([seconds,nanos]:[number,number]) => seconds*1000+nanos/1e6
const now = () => performance.timeOrigin + performance.now()
function project(span:ReadableSpan):Trace {
  const { traceId,spanId } = span.spanContext()
  const { correlation,phase,category,receipt,call,source } = span.attributes
  return { traceId,spanId,parentSpanId:span.parentSpanContext?.spanId,
    correlation:String(correlation), phase:phase as Phase, stage:span.name as Stage, category:category as Category,
    startMs:ms(span.startTime),elapsedMs:ms(span.duration),
    ...(receipt && {receipt:String(receipt)}), ...(call && {call:String(call)}), ...(source && {source:source as Source}) }
}

export const revisionAttempt = new AsyncLocalStorage<ReturnType<Diagnostics['attempt']>>()

export class Diagnostics {
  private readonly site:string
  private readonly tracer?:Tracer
  private readonly counts = {requests:0, confirmations:0, executions:0, committed:0, replays:0, failed:0, disconnected:0, dropped:0}
  private state:'off'|'available'|'degraded'='off'

  constructor(site:string, sink?:Sink) {
    this.site=site
    if (!sink) return
    this.state='available'
    try {
      const provider=new BasicTracerProvider({
        sampler:new AlwaysOnSampler(),
        spanLimits:{attributeCountLimit:8,attributeValueLengthLimit:64},
        spanProcessors:[{
          onStart() {}, async forceFlush() {}, async shutdown() {},
          onEnd:span=>{
            try {
              const row=project(span)
              const emit=()=>{
                try {
                  const result=sink(row)
                  if (result instanceof Promise) void result.then(()=>{this.state='available'},()=>this.drop())
                  else this.state='available'
                } catch { this.drop() }
              }
              // Confirm auth ends before BEGIN IMMEDIATE. Offer that start
              // record before a possible process death. Never wait for the
              // sink or run it while a business transaction is open.
              if (row.stage==='auth' && row.phase==='confirm') emit()
              else queueMicrotask(emit)
            } catch { this.drop() }
          },
        }],
      })
      this.tracer=provider.getTracer('botcamp.revision')
    } catch { this.drop() }
  }

  private drop() { this.state='degraded'; this.counts.dropped++ }
  snapshot() { return { telemetry:this.state, counts:{...this.counts} } }

  attempt(response:ServerResponse) {
    const counts=this.counts, thisSite=this.site
    counts.requests++
    let phase:Phase='invalid'
    const start=now()
    let root:Span|undefined
    try { root=this.tracer?.startSpan('request',{kind:SpanKind.SERVER,startTime:start},ROOT_CONTEXT) }
    catch { this.drop() }
    let correlation=root?.spanContext().traceId ?? ''
    let call:string|undefined
    let source:Source|undefined
    const end=(span:Span|undefined,category:Category,failed=false,receipt?:string)=>{
      if (!span) return
      try {
        span.setAttributes({correlation,phase,category,call,receipt:receipt && digest(receipt).slice(0,24),
          source:category==='preview'?source:undefined})
        span.setStatus({code:failed ? SpanStatusCode.ERROR : SpanStatusCode.OK})
        span.end(now())
      } catch { this.drop() }
    }
    const begin=(stage:Exclude<Stage,'request'>,startTime=now())=>{
      let span:Span|undefined
      try {
        if (root) span=this.tracer!.startSpan(stage,{startTime},trace.setSpan(ROOT_CONTEXT,root))
      } catch { this.drop() }
      return (category:Category,failed=false,receipt?:string)=>end(span,category,failed,receipt)
    }
    const auth=begin('auth',start)
    let delivery:ReturnType<typeof begin>|undefined
    let claim:ReturnType<typeof begin>|undefined
    let receiptRead:number|undefined
    let identified=false
    let outcome:Category|undefined
    let failed=false
    let closed=response.destroyed
    let responding:ReturnType<typeof begin>|undefined
    function finish() {
      if (!closed || !outcome) return
      const lost=!response.writableFinished
      if (lost) counts.disconnected++
      end(root,outcome,failed || lost)
    }
    response.once('close',()=>{
      if (closed) return
      closed=true
      const lost=!response.writableFinished
      // A client may leave before the child returns. Timestamp that event
      // now, while the business operation continues independently.
      const sent=responding??begin('response',start)
      sent(lost?'disconnected':'sent',lost)
      finish()
    })
    return {
      begin,
      bind(actor:Actor,key:string,kind:Phase) {
        if (identified) return
        identified=true
        phase=kind
        correlation=digest(JSON.stringify([thisSite,actor,key])).slice(0,24)
        if (phase==='confirm') counts.confirmations++
        auth('ok')
      },
      claiming(id:string) { call=digest(id).slice(0,24); claim=begin('claim') },
      preview(origin:Source,id?:string) {
        source=origin
        if (id) call=digest(id).slice(0,24)
      },
      transaction(result:Outcome|undefined) {
        if (claim) {
          claim(result ? result.ok?result.status:result.error : 'claimed',!!result && !result.ok)
          claim=undefined
        }
        if (delivery) {
          if (result?.ok && result.status==='completed' && !result.replayed) {
            delivery('committed',false,result.receiptId)
            counts.committed++
          } else delivery('rolled_back',true)
          delivery=undefined
        }
      },
      executing() { counts.executions++;return begin('execute') },
      publishing() { delivery=begin('delivery') },
      checkingReceipt() { receiptRead=now() },
      complete(result:Outcome) {
        outcome=result.ok?result.status:result.error
        if (result.ok && 'callId' in result) call=digest(result.callId).slice(0,24)
        failed=!result.ok
        if (!identified) auth(result.ok?'ok':result.error,!result.ok)
        if (!result.ok) counts.failed++
        if (result.ok && result.status==='completed' && result.replayed) {
          counts.replays++
          begin('replay',receiptRead)('completed',false,result.receiptId)
        }
        if (!closed) responding=begin('response')
        finish()
      },
    }
  }
}
