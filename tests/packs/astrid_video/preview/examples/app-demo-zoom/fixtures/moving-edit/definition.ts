import type {DemoDefinition} from '../../demo-types.ts';

const assetId='passing-shapes';
const fps=30;
const duration=12;
const filename='Passing shapes.mp4';
const resolution='1280x720';

export default {
 id:'moving-edit',
 title:'Passing shapes',
 fps:24,
 canvas:{width:1600,height:900},
 workspace:{
  id:'passing-shapes-demo',projectName:'Passing Shapes',timelineId:'describing-motion',timelineName:'Describing motion',
  seed:{
   registry:{assets:{[assetId]:{file:'/astrid/light-study/passing-shapes.mp4',filename,type:'video/mp4',duration,resolution}}},
   config:{
    output:{resolution,fps,file:'passing-shapes.mp4'},
    tracks:[{id:'film',kind:'visual',label:'Film',scale:1,fit:'contain',opacity:1,blendMode:'normal'}],
    clips:[{id:'shapes',track:'film',label:'Passing shapes',clipType:'media',at:0,hold:duration,asset:assetId}]
   }
  },
  profiles:{[assetId]:{transcript:{segments:[
   {start:0,end:3.5,text:'An amber circle sits beside a blue block.'},
   {start:3.5,end:6.2,text:'The block moves toward the circle.'},
   {start:6.2,end:8.6,text:'The shapes overlap.'},
   {start:8.6,end:duration,text:'The two shapes pass each other.'}
  ]}}}
 },
 panels:{transcript:'haus.astrid.transcript-lane:transcript-lane-panel'},
 nativeExtensions:['haus.astrid.transcript-lane'],
 lanes:{words:{kindId:'astrid.transcript',transcript:true}},
 duration:4,
 poses:[{at:0,layout:'dock',panel:'transcript',lanes:['words']}],
 timeline:{revisions:[{at:1,duration:1,clips:[{id:'shapes',at:2}]}]},
} satisfies DemoDefinition;
