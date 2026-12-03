'use strict';
const IMUBLE=(()=>{
  const uuid=n=>'3895240'+n+'-95a2-47fb-87c0-aefc773b5eb9';
  const ids={service:uuid(0),data:uuid(1),command:uuid(2),ack:uuid(3)};
  function dataLine(v){
    // 19 bytes, little endian: ms/u32, accel range/u8, gyro range/u16, six raw i16 values.
    if(v.byteLength!==19)return '';
    return ['D',v.getUint32(0,true),v.getUint8(4),v.getUint16(5,true),
      ...Array.from({length:6},(_,i)=>v.getInt16(7+2*i,true))].join(',');
  }
  return {ids,dataLine};
})();
if(typeof module!=='undefined')module.exports=IMUBLE;
