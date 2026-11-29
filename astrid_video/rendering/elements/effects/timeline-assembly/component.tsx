import type {ReactElement} from 'react';
import {TimelineView} from '../../../../shared/timeline/view.tsx';
export default function Effect(props:{clip:{hold?:number};params:unknown;fps:number}):ReactElement{return <TimelineView {...props} mode="assemble"/>;}
