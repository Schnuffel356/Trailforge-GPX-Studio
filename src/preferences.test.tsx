import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import App from './App';
import {getSettings} from './storage';
import {parseGPX} from './gpx';
import {setLanguage} from './i18n';
vi.mock('./MapCanvas',()=>({MapCanvas:()=>null}));
vi.mock('./storage',async importOriginal=>({
  ...await importOriginal<typeof import('./storage')>(),getProjects:async()=>[]
}));

it('switches languages and themes without changing GPX names and restores both preferences',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener(){},removeEventListener(){}}));
  const host=document.createElement('div');
  let root=createRoot(host);
  const click=async(selector:string)=>act(async()=>host.querySelector<HTMLButtonElement>(selector)!.click());
  try {
    localStorage.setItem('trailforge-settings',JSON.stringify({theme:'system'}));
    await act(async()=>root.render(<App/>));
    expect(host.textContent).toContain('GPX importieren');
    await click('.language-toggle');
    await click('.preferences .icon-btn');
    expect(host.querySelector('.app.dark')).toBeTruthy();
    expect(host.textContent).toContain('Import GPX');
    expect(host.textContent).toContain('Track analysis');
    expect(document.documentElement.lang).toBe('en');
    expect(getSettings()).toMatchObject({language:'en',theme:'dark'});
    expect(parseGPX('<gpx><trk><name>Auswählen</name><trkseg><trkpt lat="45" lon="2"/></trkseg></trk></gpx>').tracks[0].name).toBe('Auswählen');
    await act(async()=>root.unmount());
    root=createRoot(host);
    await act(async()=>root.render(<App/>));
    expect(host.querySelector('.app.dark')).toBeTruthy();
    expect(host.textContent).toContain('Your tracks');
    await click('.language-toggle');
    await click('.preferences .icon-btn');
    expect(host.querySelector('.app.light')).toBeTruthy();
    expect(host.textContent).toContain('Deine Tracks');
  } finally {
    await act(async()=>root.unmount());
    localStorage.clear();
    setLanguage('de');
    vi.unstubAllGlobals();
  }
});
