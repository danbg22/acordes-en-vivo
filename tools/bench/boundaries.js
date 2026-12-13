// Comparación uno a uno: una frontera detectada no puede acertar dos cambios.
function boundaryScore(truth,detected,tolerance){
  const expected=truth.slice().sort((a,b)=>a-b);
  const found=detected.slice().sort((a,b)=>a-b);
  const errors=[];
  let i=0,j=0;
  while(i<expected.length&&j<found.length){
    const error=found[j]-expected[i];
    if(error<=-tolerance)j++;
    else if(error>=tolerance)i++;
    else{errors.push(error);i++;j++;}
  }
  const precision=errors.length/(found.length||1),recall=errors.length/(expected.length||1);
  return {precision,recall,f:2*precision*recall/(precision+recall||1),errors,
    missed:expected.length-errors.length,extra:found.length-errors.length};
}
module.exports=boundaryScore;
