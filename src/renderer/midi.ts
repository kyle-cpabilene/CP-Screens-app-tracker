// Hidden window: sends MIDI with Web MIDI (CoreMIDI on the Mac) and reports
// the output ports to the main process whenever they change.

interface Cps {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  on: (channel: string, fn: (payload: unknown) => void) => () => void;
}
const cps = (window as unknown as { cps: Cps }).cps;

async function main() {
  if (!navigator.requestMIDIAccess) {
    await cps.invoke('midi:ports', [], 'Web MIDI is not available');
    return;
  }
  let access: MIDIAccess;
  try {
    access = await navigator.requestMIDIAccess({ sysex: false });
  } catch (e) {
    await cps.invoke('midi:ports', [], `MIDI access refused: ${(e as Error).message}`);
    return;
  }
  const report = () => void cps.invoke('midi:ports', [...access.outputs.values()].map((o) => o.name ?? o.id));
  access.onstatechange = report;
  report();
  cps.on('midi:send', (payload) => {
    const { port, bytes } = payload as { port: string; bytes: number[] };
    const out = [...access.outputs.values()].find((o) => (o.name ?? o.id) === port);
    if (!out) return void cps.invoke('midi:log', `Port "${port}" went away`);
    try {
      out.send(bytes);
    } catch (e) {
      void cps.invoke('midi:log', `Send failed on "${port}": ${(e as Error).message}`);
    }
  });
}

void main();
