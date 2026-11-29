import type {AstridExtension,DataKindSourceItem} from '@astrid/editor-sdk';
import type {DemoWorkspace} from '@/app/demo/index.tsx';

export interface DemoView {
 layout: 'dock' | 'compact';
 panel: string;
 lanes: readonly string[];
 preview: string;
 focus: string;
}

export interface DemoBeat {
 id: string;
 view: string;
 frames: number;
 move: number;
 section: string;
 title: string;
 detail: string;
 interaction?: string;
 actions?: readonly {target:string; from:number; to:number; start:number; end:number}[];
}

type DemoLane = {
 kindId: string;
 transcript?: true;
 schemaRef?: string;
 items?: readonly DataKindSourceItem[];
};

/** Authored data consumed by both the browser host and the local director. */
export interface LegacyDemoDefinition {
 id: string;
 title: string;
 outputFile?: string;
 fps: number;
 canvas: {width:number; height:number};
 deviceScaleFactor?: number;
 workspace: DemoWorkspace;
 source: {id:string; binding:string; fps:number; first:number; last:number; rate:number};
 nativeExtensions?: readonly string[];
 panels: Readonly<Record<string,string>>;
 lanes?: Readonly<Record<string,DemoLane>>;
 previews?: readonly string[];
 views: Readonly<Record<string,DemoView>>;
 actions?: Readonly<Record<string,{default:number; min:number; max:number}>>;
 beats: readonly DemoBeat[];
}

export interface ModernDemoDefinition {
 id:string; title:string; outputFile?:string; fps:number;
 canvas:{width:number;height:number}; deviceScaleFactor?:number;
 workspace:DemoWorkspace; nativeExtensions?:readonly string[];
 panels:Readonly<Record<string,string>>; lanes?:Readonly<Record<string,DemoLane>>;
 previews?:readonly string[]; duration:number;
 poses:readonly {at:number;name?:string;layout:'dock'|'compact';panel:string;lanes:readonly string[];transition?:{duration:number};title?:string}[];
 accents?:readonly {at:number;target:string;effect:'spotlight';duration:number}[];
 chat?:{seed:number;messages:readonly {id:string;role:'user'|'assistant';at:number;duration:number;text:string}[];actions:readonly {id:string;start:number;end:number;name:string;status:'done'|'failed'|'running';result?:string}[]};
 timeline?:{buildUp?:{initial?:readonly string[];order?:readonly string[]};revisions?:readonly {at:number;duration:number;clips:readonly {id:string;at?:number;duration?:number;asset?:string}[]}[]};
 playback?:readonly ({at:number;action:'play'|'pause'}|{at:number;action:'seek';to:number})[];
}
export type DemoDefinition=LegacyDemoDefinition|ModernDemoDefinition;

export interface DemoBrowserEffects {
 extensions?: readonly AstridExtension[];
 paint?(mode:string,actions:Record<string,number>,sourceFrame:number,marker:Element|undefined):void;
 clear?():void;
}
