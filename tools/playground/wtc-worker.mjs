import { runWithDemo } from './wtc-program.mjs';
self.onmessage = async ({ data }) => {
  try {
    const result = await runWithDemo(
      data,
      async () => {
        const response = await fetch(new URL('../../src/wtc/demo-authority.json', import.meta.url));
        if (!response.ok) throw new Error('Demo authority unavailable.');
        return new Uint8Array(await response.arrayBuffer());
      },
      async () => {
        const response = await fetch(new URL('../../src/wtc/demo-elapsed.json', import.meta.url));
        if (!response.ok) throw new Error('Demo UTC mapping unavailable.');
        return response.text();
      },
    );
    self.postMessage({ status: 'completed', runtime: 'javascript', result });
  } catch (error) {
    self.postMessage({ status: 'error', runtime: 'javascript', error: error.message });
  }
};
