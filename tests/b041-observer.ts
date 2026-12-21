// Loaded only into the isolated server under test. Record no destination,
// body or credential. The browser driver reads this stream independently.
import { subscribe } from 'node:diagnostics_channel'
import { writeSync } from 'node:fs'

for (const event of ['net.client.socket', 'http.client.request.start', 'undici:request:create']) {
  subscribe(event, () => writeSync(2, event + '\n'))
}
writeSync(2, 'observing\n')
