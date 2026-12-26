import {act, type ComponentProps} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import App from './App';
import type {MapCanvas} from './MapCanvas';
import {emptyProject} from './types';
import {parseGPX} from './gpx';
import fixture from './fixtures/optimization.gpx?raw';

let map:ComponentProps<typeof MapCanvas>;
vi.mock('./MapCanvas',()=>({MapCanvas:(props:ComponentProps<typeof MapCanvas>)=>{map=props;return null;}}));
vi.mock('./ChartPanel',()=>({ChartPanel:()=>null}));
vi.mock('./storage',async(importOriginal)=>{
  const storage=await importOriginal<typeof import('./storage')>();
  return {...storage,getProjects:async()=>[{...emptyProject(),...parseGPX(fixture)}],saveProject:vi.fn(async()=>{})};
});

it('zeigt nach Einfügen und Verschieben wieder die Eigenschaften desselben Tracks und wendet die automatische Optimierung an',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener(){},removeEventListener(){}}));
  const host=document.createElement('div');
  const root=createRoot(host);
  const click=async(selector:string)=>{
    const button=host.querySelector<HTMLButtonElement>(selector);
    expect(button).toBeTruthy();
    await act(async()=>button!.click());
  };
  try {
    await act(async()=>root.render(<App/>));
    const track=map.project.tracks[0];
    await act(async()=>map.onInsert(track.id,0,1,60.0001,15.0001));
    const id=map.selectedPointId!;
    await act(async()=>map.onMove(track.id,id,60.0002,15.0002));
    await click('.inspector-back');
    expect(host.querySelector('.inspector-track-heading')?.textContent).toContain(track.name);
    expect(map.project.tracks[0].segments[0][1]).toMatchObject({id,lat:60.0002,lon:15.0002});
    await act(async()=>map.onSelect(track.id,id,false));
    await click('.map-properties');
    expect(map.selectedPointId).toBeNull();
    expect(map.selectedTrackId).toBe(track.id);
    await click('.inspector-primary');
    expect(host.querySelector<HTMLSelectElement>('.optimize-block select')?.value).toBe('auto');
    await click('.optimize-block button.accent-button');
    const result=map.project.tracks[0].segments[0];
    expect(result.length).toBeLessThan(752);
    const originalIds=new Set([id,...track.segments[0].map(p=>p.id)]);
    const retained=result.filter(p=>originalIds.has(p.id));
    expect(retained.length).toBeLessThan(originalIds.size);
    expect(result.length-retained.length).toBeGreaterThan(0);
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
