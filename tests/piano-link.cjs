// Node 22.13+. No Web MIDI device or network required.
const assert = require('node:assert/strict');
const {unpack,playable} = require('../js/piano-link.js');
const sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
assert.deepEqual(unpack('Piano1-'+btoa(sdp)+'\n','offer'),{type:'offer',sdp});
assert.equal(unpack('Piano2-'+btoa(sdp),'answer').sdp,sdp);
assert.throws(()=>unpack('Piano2-'+btoa(sdp),'offer'));
assert.throws(()=>unpack('Piano1-'+btoa(sdp+'m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'),'offer'));
assert.throws(()=>unpack('Piano1-'+'x'.repeat(24000),'offer'));
for(const msg of [[144,60,64],[159,21,0],[128,108,1],[176,64,127],[191,123,0],[176,120,0]]) assert(playable(new Uint8Array(msg)));
for(const msg of [[144,60],[144,60,0,1],[144,20,127],[151,109,1],[176,1,0],[240,60,0],[144,60,128]]) assert(!playable(new Uint8Array(msg)));
console.log('PASS: pairing code types, no media tracks, limited MIDI events');
