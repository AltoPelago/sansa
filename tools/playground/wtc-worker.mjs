import { demoAuthority, runWtcPlaygroundProgram } from './wtc-program.mjs';
self.onmessage = async ({ data }) => {
  try {
    const response = await fetch(new URL('../../src/wtc/demo-authority.json', import.meta.url));
    if (!response.ok) throw new Error('Demo authority unavailable.');
    const authority = await demoAuthority(new Uint8Array(await response.arrayBuffer()));
    const result = runWtcPlaygroundProgram(data, authority);
    self.postMessage({ status: 'completed', runtime: 'javascript', result });
  } catch (error) {
    self.postMessage({ status: 'error', error: error.message });
  }
};
