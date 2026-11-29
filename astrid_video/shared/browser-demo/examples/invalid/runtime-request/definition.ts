import type {DemoDefinition} from '../../demo-types.ts';

const assetId='passing-shapes';
const fps=30;
const duration=12;
const filename='Passing shapes.mp4';
const resolution='1280x720';

export default {
 id:'runtime-request',
 title:'Invalid API request effect',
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
 source:{id:assetId,binding:'sha256:393c57e05cf8a267ac479cf3bd870eaf45cd4b7355d565431c0266c126131763',fps,first:1,last:duration*fps-1,rate:1.45},
 nativeExtensions:['haus.astrid.transcript-lane'],
 previews:['runtime'],
 panels:{inspector:'host:properties',transcript:'haus.astrid.transcript-lane:transcript-lane-panel'},
 lanes:{words:{kindId:'astrid.transcript',transcript:true}},
 views:{
  standard:{layout:'dock',panel:'inspector',lanes:[],preview:'runtime',focus:'none'},
  transcript:{layout:'dock',panel:'transcript',lanes:[],preview:'runtime',focus:'panel'},
  timeline:{layout:'compact',panel:'inspector',lanes:['words'],preview:'runtime',focus:'lane.words'},
  combined:{layout:'dock',panel:'transcript',lanes:['words'],preview:'runtime',focus:'none'}
 },
 beats:[
  {id:'intro',view:'standard',frames:32,move:0,section:'ASTRID · PASSING SHAPES',title:'Describe what moves.',detail:'A short study in timing and motion.'},
  {id:'read',view:'transcript',frames:48,move:12,section:'TRANSCRIPT PANEL · FIXTURE',title:'Read alongside the picture.',detail:'The fixture describes the shapes as they move.'},
  {id:'map',view:'timeline',frames:56,move:12,section:'TRANSCRIPT LANE · FIXTURE',title:'Put each cue on the timeline.',detail:'The same descriptions appear at their source times.'},
  {id:'outro',view:'combined',frames:32,move:12,section:'ASTRID · PASSING SHAPES',title:'Keep the picture and cues together.',detail:'One clip with a transcript panel and lane.'}
 ]
} satisfies DemoDefinition;
