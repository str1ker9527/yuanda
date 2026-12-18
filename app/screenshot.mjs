import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script=fileURLToPath(new URL('./recognize-form.js',import.meta.url));

// The OS receives only validated PNG bytes on stdin. No temporary copy or user-supplied script.
export async function readScreenshot({window,dialog,images}) {
  if(process.platform!=='darwin') throw Error('目前仅 macOS 支持本机截图识别，仍可从插入菜单导入图片。');
  const result=await dialog.showOpenDialog(window,{title:'识别浅色表单截图（本机处理）',properties:['openFile'],
    filters:[{name:'静态 PNG · 最高 4 MiB / 4096 K 像素',extensions:['png']}]});
  if(result.canceled) return null;
  const [image]=await images.fromFiles(result.filePaths);
  if(image.sourceFormat!=='png'||image.animated||image.naturalWidth*image.naturalHeight>4194304)
    throw Error('请裁剪为静态 PNG，像素总数不超过 4,194,304。');
  const lines=await new Promise((resolve,reject)=>{
    const failure=()=>reject(Error('系统文字识别未完成。请确认 Mac 支持中英文识别，或裁剪截图后再试。'));
    const child=execFile('/usr/bin/osascript',['-l','JavaScript',script],{timeout:18000,maxBuffer:256*1024},(err,stdout)=>{
      if(err) return failure();
      try{resolve(JSON.parse(stdout));}catch{failure();}
    });
    child.stdin.on('error',failure);
    child.stdin.end(Buffer.from(image.src.split(',')[1],'base64'));
  });
  return {src:image.src,lines};
}
