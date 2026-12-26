import {act, type ComponentProps} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import App from './App';
import type {MapCanvas} from './MapCanvas';
import {emptyProject, type Project} from './types';

let state:ComponentProps<typeof MapCanvas>;
let initial:Project;
vi.mock('./MapCanvas',()=>({MapCanvas:(props:typeof state)=>{state=props;return null;}}));
vi.mock('./ChartPanel',()=>({ChartPanel:()=>null}));
vi.mock('./storage',async(load)=>{
  const storage=await load<typeof import('./storage')>();
  return {...storage,getProjects:async()=>[initial],saveProject:vi.fn(async()=>{})};
});

it('verwaltet 50 Tracks, optimiert nur die Auswahl und entfernt gelöschte Tracks aus der Verbindungsreihenfolge',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener(){},removeEventListener(){}}));
  const confirm=vi.fn(()=>true);
  vi.stubGlobal('confirm',confirm);
  initial=emptyProject();
  initial.waypoints=[{id:'poi',lat:46,lon:2}];
  initial.tracks=Array.from({length:50},(_,i)=>({
    id:String(i),name:'Tour '+i,color:'#abcdef',visible:i%2===0,kind:'track',
    segments:[[0,1,2,900].map((n,j)=>({id:i+'-'+j,lat:46,lon:2+n/10000}))]
  }));
  const host=document.createElement('div');
  const root=createRoot(host);
  const click=async(label:string)=>{
    const button=Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.trim()===label||b.title.startsWith(label));
    expect(button?.disabled).toBe(false);
    await act(async()=>button!.click());
  };
  const boxes=()=>Array.from(host.querySelectorAll<HTMLInputElement>('.track-card input[type=checkbox]'));
  try {
    await act(async()=>root.render(<App/>));
    await click('Alle auswählen');
    expect(boxes().filter(b=>b.checked)).toHaveLength(50);
    vi.useFakeTimers();
    try {
      await click('Auswahl optimieren');
      await act(async()=>{await vi.runAllTimersAsync();});
    } finally {vi.useRealTimers();}
    await click('50 Tracks optimieren');
    expect(state.project.tracks.every(t=>t.segments[0].length>4)).toBe(true);
    await click('Rückgängig');
    expect(state.project.tracks).toEqual(initial.tracks);
    await click('Alle abwählen');
    expect(boxes().filter(b=>b.checked)).toHaveLength(0);
    for(const i of [0,1,2])await act(async()=>boxes()[i].click());
    await click('Track löschen');
    expect(host.querySelector('.merge-order')?.textContent).toContain('Tour 1');
    expect(host.querySelectorAll('.merge-order div')).toHaveLength(2);
    expect(host.querySelector('.merge-order')?.textContent).not.toContain('Tour 0');
    await click('Auswahl optimieren');
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,25));});
    await click('2 Tracks optimieren');
    expect(state.project.tracks.slice(0,2).every(t=>t.segments[0].length>4)).toBe(true);
    expect(state.project.tracks.slice(2)).toEqual(initial.tracks.slice(3));
    await click('Rückgängig');
    expect(state.project.tracks).toEqual(initial.tracks.slice(1));
    confirm.mockReturnValueOnce(false);
    await click('Alle Tracks löschen');
    expect(state.project.tracks).toHaveLength(49);
    await click('Alle Tracks löschen');
    expect(state.project.tracks).toHaveLength(0);
    expect(state.project.waypoints).toEqual(initial.waypoints);
    await click('Rückgängig');
    expect(boxes()).toHaveLength(49);
    expect(boxes().filter(b=>b.checked)).toHaveLength(0);
    expect(host.querySelector('.merge-order')).toBeNull();
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});

it('öffnet ein leeres Projekt direkt auf der Karte und erlaubt den GPX-Import',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener(){},removeEventListener(){}}));
  initial=emptyProject();
  const host=document.createElement('div');
  const root=createRoot(host);
  try {
    await act(async()=>root.render(<App/>));
    expect(state.project.id).toBe(initial.id);
    expect(host.querySelector('.map-welcome')).toBeNull();
    expect(host.textContent).not.toContain('Jede Route erzählt');
    const picker=host.querySelector<HTMLInputElement>('input[type=file][multiple]')!;
    const open=vi.spyOn(picker,'click').mockImplementation(()=>{});
    const button=Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.includes('GPX importieren'));
    await act(async()=>button!.click());
    expect(open).toHaveBeenCalledOnce();
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
