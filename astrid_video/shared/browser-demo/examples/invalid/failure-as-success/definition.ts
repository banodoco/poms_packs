import type {DemoDefinition} from '../../demo-types.ts';

const assetId='passing-shapes';
const fps=24;
const duration=6;
const config={output:{fps:30},tracks:[{id:'film',kind:'visual',label:'Film'}],clips:[{id:'shapes',track:'film',label:'Passing shapes',clipType:'media',at:0,hold:12,asset:assetId}]};
const registry={assets:{[assetId]:{file:'/astrid/light-study/passing-shapes.mp4',filename:'Passing shapes.mp4',type:'video/mp4',duration:12,resolution:'1280x720'}}};
const workspace={id:'passing-shapes-invalid',projectName:'Passing Shapes',timelineId:'describing-motion',timelineName:'Describing motion',seed:{config,registry}};
const base={id:'failure-as-success',title:'Invalid Passing Shapes case',fps,canvas:{width:1600,height:900},workspace,panels:{inspector:'host:properties'},duration,poses:[{at:0,layout:'dock',panel:'inspector',lanes:[]}]};
const demo={...base,chat:{seed:1,messages:[],actions:[{id:'failed-render',start:1,end:2,name:'Render',status:'failed',result:'Render failed after a decoding error'}]}};
export default demo satisfies DemoDefinition;
