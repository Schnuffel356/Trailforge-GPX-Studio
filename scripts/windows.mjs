import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
const read = file => readFileSync(file, 'utf8');
const template = read('macos/Editor.template.html');
const parts = {STYLE:read('dist/editor.css'), EDITOR:read('dist/editor.js'), BRIDGE:read('windows/bridge.js')};
writeFileSync('windows/Editor.html', template.replace(/{{(STYLE|EDITOR|BRIDGE)}}/g, (_, key) => parts[key]));
writeFileSync('windows/Notices.txt', read('windows/ThirdParty.txt')+'\n\n'+read('macos/Lizenzhinweise.txt'));
mkdirSync('build', {recursive:true});
const options = {cwd:'windows', stdio:'inherit'};
execFileSync('go', ['run','github.com/akavel/rsrc@v0.10.2','-arch','amd64','-manifest','app.manifest','-ico','Trailforge.ico','-o','resources_windows_amd64.syso'], options);
execFileSync('go', ['build','-trimpath','-buildvcs=false','-ldflags=-H=windowsgui -s -w','-o','../build/Trailforge-GPX-Studio.exe','.'],
  {...options,env:{...process.env,GOOS:'windows',GOARCH:'amd64',CGO_ENABLED:'0'}});
