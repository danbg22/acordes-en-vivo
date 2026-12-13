// El mismo PCM mono alimenta el reconocimiento de acordes e instrumentos.
class CaptureProcessor extends AudioWorkletProcessor {
  constructor(){
    super();
    this.buffer=new Float32Array(4096);
    this.length=0;
  }

  process(inputs){
    const channels=inputs[0];
    if(!channels.length)return true;
    for(let i=0;i<channels[0].length;i++){
      let value=0;
      for(const channel of channels)value+=channel[i];
      this.buffer[this.length++]=value/channels.length;
      if(this.length===this.buffer.length){
        this.port.postMessage({samples:this.buffer,endTime:currentTime+(i+1)/sampleRate},[this.buffer.buffer]);
        this.buffer=new Float32Array(4096);
        this.length=0;
      }
    }
    return true;
  }
}
registerProcessor('acv-capture',CaptureProcessor);
