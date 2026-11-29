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
export interface DemoDefinition {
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

export interface DemoBrowserEffects {
 extensions?: readonly AstridExtension[];
 paint?(mode:string,actions:Record<string,number>,sourceFrame:number,marker:Element|undefined):void;
 clear?():void;
}
