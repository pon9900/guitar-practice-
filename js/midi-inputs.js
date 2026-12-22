// Web MIDI Connect may list its own keyboard and loopback ports before BLE MIDI.
export function inputList(access) {
  const all=access?.inputs;
  return Array.from(all?.values?.() ?? Object.values(all || {}))
    .filter(p=>p && p.type!=='output' && p.state!=='disconnected');
}

export function inputRank(port) {
  const name=String(port?.name || '');
  if (/on[ -]?screen|virtual|loop[ -]?back|midi file|network session|iab bus|iac (driver|bus)|software keyboard/i.test(name)) return 0;
  if (/kawes|piano|digital keyboard|bluetooth|\bble\b|usb[ -]?midi/i.test(name)) return 2;
  return 1;
}

export function preferredInput(ports, current, pinned) {
  // Keep an explicit choice even when the host recreates the port objects.
  const previous=ports.includes(current) ? current :
    current?.id ? ports.find(p=>p.id===current.id) : undefined;
  if (previous && (pinned || inputRank(previous)>0)) return previous;
  return ports.reduce((best,p)=>!best || inputRank(p)>inputRank(best) ? p : best,previous);
}
