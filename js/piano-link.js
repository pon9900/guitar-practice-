// Manual signaling for two trusted devices. No server, audio tracks or MIDI output.
const prefix = {offer:'Piano1-',answer:'Piano2-'};
export function unpack(text,type) {
  const code = text.replace(/\s/g,'');
  if (!code.startsWith(prefix[type]) || code.length>24000) throw Error('code');
  const sdp=atob(code.slice(prefix[type].length));
  const media=sdp.split(/\r?\n/).filter(line=>line.startsWith('m='));
  if (media.length!==1 || !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0])) throw Error('media');
  return {type,sdp};
}
export function playable(bytes) {
  if (bytes.length!==3 || bytes[1]>127 || bytes[2]>127) return false;
  const type=bytes[0]&240;
  return type===176 ? [64,120,123].includes(bytes[1]) :
    (type===128 || type===144) && bytes[1]>=21 && bytes[1]<=108;
}
async function localCode(pc,description) {
  await pc.setLocalDescription(description);
  if (pc.iceGatheringState!=='complete') await new Promise(resolve=>{
    const timer=setTimeout(done,4500);
    function done(){clearTimeout(timer);pc.onicegatheringstatechange=null;resolve()}
    pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete') done()};
  });
  const {type,sdp}=pc.localDescription;
  return prefix[type]+btoa(sdp);
}
export function pianoLink({ready,ended,receive,prepare}) {
  const $ = id=>document.getElementById('link-'+id);
  const modal=$('dialog'), message=$('message'), code=$('code'), remote=$('remote'), submit=$('submit');
  let peer, channel, role, timer, connected=false;
  function close(reason='') {
    const wasConnected=connected;
    const old=peer;
    peer=channel=role=null;
    connected=false;
    clearTimeout(timer);
    old?.close();
    code.value=remote.value='';
    if (modal.open) modal.close();
    if (wasConnected || reason) ended(reason);
  }
  const wifiError='จับคู่ไม่สำเร็จ · ตรวจว่าใช้ Wi-Fi เดียวกัน อนุญาตเครือข่ายภายใน และไม่ได้ใช้ Wi-Fi สำหรับแขก';
  function deadline(ms,reason='รหัสหมดอายุแล้ว ลองสร้างรหัสใหม่'){
    clearTimeout(timer);
    timer=setTimeout(()=>close(reason),ms);
  }
  function start(sender) {
    if (typeof RTCPeerConnection==='undefined') throw Error('unavailable');
    const pc=peer=new RTCPeerConnection({iceServers:[]});
    role=sender?'send':'receive';
    deadline(300000);
    const lost=()=>{if (pc===peer) close(connected?'การเชื่อมต่อระหว่างเครื่องขาดแล้ว ลองจับคู่ใหม่':wifiError)};
    pc.onconnectionstatechange=()=>{
      if (['closed','disconnected','failed'].includes(pc.connectionState)) lost();
    };
    pc.oniceconnectionstatechange=()=>{
      if (pc.iceConnectionState==='failed') lost();
    };
    function bind(ch) {
      if (peer!==pc || ch.label!=='piano-1' || channel) return ch.close();
      channel=ch;
      ch.binaryType='arraybuffer';
      ch.onclose=ch.onerror=lost;
      ch.onmessage=e=>{
        if (pc!==peer || !connected || sender || !(e.data instanceof ArrayBuffer) || e.data.byteLength!==3) return;
        const bytes=new Uint8Array(e.data);
        if (playable(bytes)) receive(bytes);
      };
      ch.onopen=()=>{
        if (pc!==peer) return;
        clearTimeout(timer);
        connected=true;
        code.value=remote.value='';
        modal.close();
        ready(role);
      };
    }
    if (sender) bind(pc.createDataChannel('piano-1'));
    else pc.ondatachannel=e=>bind(e.channel);
    return pc;
  }
  function reset(sender){
    $('help').hidden=sender;
    $('pair').hidden=!sender;
    $('out').hidden=true;
    $('in').hidden=sender;
    remote.value=code.value=message.textContent='';
    submit.disabled=false;
    $('copy').textContent='คัดลอกรหัส';
    $('copy-url').textContent='คัดลอกลิงก์ห้องซ้อม';
    $('title').textContent=sender?'ส่ง MIDI ไปมือถือ':'เชื่อมเปียโน';
  }
  async function open(sender=false) {
    if (peer) return close();
    reset(sender);
    modal.showModal();
    if (!sender) return;
    message.textContent='กำลังสร้างรหัส…';
    let pc;
    try {
      pc=start(true);
      const offer=await localCode(pc,await pc.createOffer());
      if (pc!==peer) return;
      code.value=offer;
      $('out').hidden=$('in').hidden=false;
      $('instruction').textContent='1. คัดลอกรหัสนี้ไปวางบนมือถือในหน้า “รับจากคอม”';
      $('prompt').textContent='2. วางรหัสตอบกลับจากมือถือที่นี่';
      submit.textContent='ยืนยันการจับคู่';
      message.textContent='';
    } catch {if (!pc || pc===peer) close('สร้างรหัสไม่ได้ ลองใช้ Chrome บนคอมพิวเตอร์')}
  }
  $('join').onclick=()=>{
    reset(false);
    $('help').hidden=true;
    $('pair').hidden=false;
    $('title').textContent='รับจากคอม';
    $('prompt').textContent='ที่คอมให้กด “เชื่อม MIDI” แล้วกด “ส่งไปมือถือ” นำรหัสที่ได้มาวางที่นี่';
    submit.textContent='สร้างรหัสตอบกลับ';
  };
  submit.onclick=async()=>{
    const sender=role==='send';
    let description;
    try {description=unpack(remote.value,sender?'answer':'offer')}
    catch {message.textContent='รหัสไม่ถูกต้อง ตรวจว่าคัดลอกมาครบและถูกเครื่อง';return}
    submit.disabled=true;
    message.textContent='กำลังจับคู่…';
    let pc;
    try {
      if (!sender) prepare();
      pc=sender?peer:start(false);
      await pc.setRemoteDescription(description);
      if (pc!==peer) return;
      if (sender) {
        const noRoute=![description.sdp,pc.localDescription.sdp].some(sdp=>sdp.includes('a=candidate:'));
        deadline(30000,noRoute?'เบราว์เซอร์หาเส้นทางเชื่อมต่อไม่ได้ ตรวจสิทธิ์เครือข่ายภายใน หรือลองใช้ Web MIDI Connect':wifiError);
        message.textContent='รอมือถือเชื่อมต่อ ให้เปิดเว็บไว้ทั้งสองเครื่อง';
      } else {
        const reply=await localCode(pc,await pc.createAnswer());
        if (pc!==peer) return;
        code.value=reply;
        $('in').hidden=true;
        $('out').hidden=false;
        $('instruction').textContent='คัดลอกรหัสตอบกลับไปวางบนคอม แล้วกดยืนยัน';
        message.textContent='เปิดหน้านี้ไว้ระหว่างรอคอมยืนยัน';
      }
    } catch {if (!pc || pc===peer) close('จับคู่ไม่สำเร็จ ให้สร้างรหัสใหม่บนคอมและลองอีกครั้ง')}
  };
  $('copy').onclick=async()=>{
    try {await navigator.clipboard.writeText(code.value);$('copy').textContent='คัดลอกแล้ว ✓'}
    catch {code.select();message.textContent='เลือกรหัสทั้งหมดแล้วกดคัดลอก'}
  };
  $('url').value=location.origin+location.pathname+'#piano';
  $('copy-url').onclick=async()=>{
    try {await navigator.clipboard.writeText($('url').value);$('copy-url').textContent='คัดลอกแล้ว ✓'}
    catch {$('url').select()}
  };
  $('cancel').onclick=()=>close();
  modal.oncancel=e=>{e.preventDefault();close()};
  return {
    open,close,
    get sending(){return connected && role==='send'},
    get receiving(){return connected && role==='receive'},
    get pairing(){return !!peer && !connected},
    send(bytes) {
      if (!connected || role!=='send' || !playable(bytes)) return;
      if (channel.readyState!=='open' || channel.bufferedAmount>3000) return close('ส่งโน้ตไม่ทัน กรุณาจับคู่ใหม่');
      try {channel.send(new Uint8Array(bytes))} catch {close('การส่ง MIDI หยุดแล้ว')}
    }
  };
}
