"""只读复核 bb0c52de 的 QA 报告、源目录快照和两套成功记录。从该次 QA 运行目录执行，使用 python3，不代跑产品或数据库核账。"""
import json,pathlib,collections
def read(f):return json.loads(pathlib.Path(f).read_bytes())
a=read("evidence/source-before.json"); b=read("evidence/source-after.json"); w=read("evidence/r3-workers-final.json")["result"]
l=read("loadtest-evidence/qa-b043-r3-loadtest-report.json"); t=read("r3-rev6-evidence/r3-rev6-summary.json")
assert a["head"]=="bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15" and a["tree"]=="d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc"
assert a["head"]==t['commit']==l['commit'] and a['tree']==t['tree']==l['tree']
assert {k for k in a if a[k]!=b[k]}=={'capturedAt'}
assert len(a['fileHashes'])==139 and all(i['state']=='completed' for i in w['items'][:6])
assert len(l['walSnapshots'])==4 and all(x['nodeReadOnly']['journalMode']=='wal' and x['nodeReadOnly']['integrity']=='ok' and x['nodeReadOnly']['fkCount']==x['sqlite3CliReadOnly']['exitCode']==0 for x in l['walSnapshots'])
s=l['stages'];assert len(s)==4
for z,n,seconds in zip(s,[50,200,500,1000],[15,15,15,60]):
 assert z['targetClients']==z['actualActiveClients']==z['peakActualInFlight']==n and z['durationSec']>=seconds
 assert z['totalCompleted']==z['totalInitiated'] and z['peakSocketWaitQueue']==z['timeouts']==z['connectErrors']==z['unexpectedErrors']==0
assert sum(z['totalCompleted'] for z in s)==170640 and sum(z['expectedRejects'] for z in s)==28406
u=l['peakC1000TimeSlices']; assert min(u['readHistoryActiveSpanSec'],u['newReviewActiveSpanSec'])>=60
v=u['per10sSlices']; assert len(v)==6
assert all(z['peakInFlight']==1000 and z['otherErrors']==0 and min(z[k] for k in ['newReviewSucceeded','readHistorySucceeded','replaySucceeded','previewSucceeded','cancelSucceeded','expectedRejects'])>0 for z in v)
assert t['table22Conservation']['allOk'] and t['siteFileHashLock']['allByteIdentical']
def gen(f):
 with open("loadtest-evidence/"+f+".jsonl") as stream:
  for line in stream: yield json.loads(line)
def sig(r,keys):
 from hashlib import sha256
 return sha256(json.dumps([r[k] for k in keys],sort_keys=True,ensure_ascii=False).encode()).digest()
kr=tuple(next(gen('b043-success')))
ke=('actor','taskId','baseVersionId','expectedLatestVersionId','fileId','start','end','number','keyHash','bodyHash','inputHash','versionId','receiptId','messageId','replyId')
seen=set(); hashes={}; edits={}; outcomes=collections.Counter()
for r in gen('client-unique-ledger'):
 assert r['expectedOutcome']==r['actualOutcome']==r['outcome'] and r['reviewId'] not in seen and r['receiptId'] not in hashes
 hashes[r['receiptId']]=sig(r,kr);seen.add(r['reviewId']);outcomes[r['outcome']]+=1
for r in gen('client-edits-ledger'):
 assert r['receiptId'] not in hashes and r['receiptId'] not in edits and r['bodyHash']==r['expectedBodySha256']
 edits[r['receiptId']]=sig(r,ke)
print('review/edit',len(hashes),len(edits),outcomes)
assert len(hashes)==60071 and len(edits)==11
rev=0
for r in gen('b043-success'):
 if 'reviewId' in r: assert hashes.pop(r['receiptId'])==sig(r,kr)
 elif 'receiptId' in r: assert edits.pop(r['receiptId'])==sig(r,ke)
 else:
  assert list(r)==['revoked']
  rev+=1
print('unmatched rows',len(hashes),len(edits),'revoked',rev)
assert not hashes and not edits and rev==8
print('PASS',a['head'],a['tree'],len(a['fileHashes']),'files',len(v),'windows',sum(z['totalCompleted'] for z in s),'requests')
