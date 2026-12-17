const os = require("os");
const fs = require("fs");

function cpuTimes() {
  return os.cpus().reduce((sum, cpu) => {
    sum.idle += cpu.times.idle;
    sum.total += Object.values(cpu.times).reduce((a,b) => a+b,0);
    return sum;
  }, {idle:0,total:0});
}
function createServerStats(root) {
  let previous = cpuTimes();
  let snapshot = null;
  function sample() {
    const current = cpuTimes();
    const total = current.total - previous.total;
    const idle = current.idle - previous.idle;
    previous = current;
    const ramTotal = os.totalmem();
    let ramFree = os.freemem();
    try {
      const available = fs.readFileSync("/proc/meminfo","utf8").match(/^MemAvailable:\s+(\d+)\s+kB/m);
      if (available) ramFree = Number(available[1])*1024;
    } catch {}
    let disk = null;
    try {
      const s = fs.statfsSync(root);
      disk = {total:s.blocks*s.bsize, used:(s.blocks-s.bfree)*s.bsize, available:s.bavail*s.bsize};
    } catch {}
    const cpus = os.cpus();
    const model = [...new Set(cpus.map(cpu => cpu.model?.trim()).filter(Boolean))].join(' / ');
    snapshot = {
      sampledAt: new Date().toISOString(),
      cpu: {percent: total > 0 ? Math.min(100,Math.max(0,100*(1-idle/total))) : null, cores:cpus.length, model:model || null},
      ram: {total:ramTotal,used:Math.max(0,ramTotal-ramFree)},
      disk
    };
    return snapshot;
  }
  sample();
  const timer = setInterval(sample,60000);
  timer.unref();
  return {get:()=>snapshot,stop:()=>clearInterval(timer)};
}
module.exports = {createServerStats};
