const net=require('net');
const {readConfig,writeEnv}=require('../src/services/env_config');
async function freePort(host='127.0.0.1') {
  return new Promise((resolve,reject)=>{
    const server=net.createServer();server.once('error',reject);
    server.listen(0,host,()=>{const port=server.address().port;server.close(error=>error?reject(error):resolve(port));});
  });
}
async function selectPort(file) {
  const config=readConfig(file);
  if(config.web?.enabled&&config.web.random_port!==false) {
    config.web.port=await freePort(config.web.host||'127.0.0.1');
    writeEnv(file,config);
  }
  return config.web?.port;
}
if(require.main===module)selectPort(process.argv[2]).then(port=>console.log(`Внутренний порт панели: ${port}`)).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={freePort,selectPort};
