function localClock(zone,now=new Date()) {
  return new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
}
function zoneFromClock(clock,now=new Date(),preferred=[]) {
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock))throw new Error("Введи время в формате ЧЧ:ММ.");
  const [h,m]=clock.split(":").map(Number);
  const raw=h*60+m-now.getUTCHours()*60-now.getUTCMinutes();
  const offsets=[raw,raw-1440,raw+1440].filter(x=>x>=-720&&x<=840);
  const zones=[...preferred,...Array.from({length:27},(_,i)=>i-12).map(x=>x===0?"UTC":"Etc/GMT"+(x>0?"-":"+")+Math.abs(x)), "Asia/Kolkata","Asia/Kathmandu","Asia/Kabul","Asia/Tehran","Asia/Yangon","Australia/Darwin","Australia/Eucla","Pacific/Chatham","Australia/Adelaide","America/St_Johns","Pacific/Marquesas"];
  const match=zones.find(zone=>{
    try {
      const [zh,zm]=localClock(zone,now).split(":").map(Number);
      const distance=Math.abs(zh*60+zm-h*60-m);
      return Math.min(distance,1440-distance)<=3;
    }catch{return false;}
  });
  if(!match||!offsets.length)throw new Error("Не удалось определить смещение. Проверь текущее время и попробуй ещё раз.");
  return match;
}

module.exports={localClock,zoneFromClock};
