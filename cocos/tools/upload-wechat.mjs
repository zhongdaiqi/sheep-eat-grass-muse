// Cocos 构建产物上传微信开发版 + 预览 QR（CI 用，密钥只走 env secret，不打印）
import ci from 'miniprogram-ci';
import fs from 'fs';
import path from 'path';

const key = process.env.WECHAT_MINI_APP_UPLOAD_KEY;
if (!key) { console.error('Missing WECHAT_MINI_APP_UPLOAD_KEY secret'); process.exit(1); }
const version = process.env.VERSION || '1.0.16';
const projectPath = path.resolve('cocos/build/wechatgame');
const cfg = JSON.parse(fs.readFileSync(path.join(projectPath, 'project.config.json'), 'utf8'));
if (!cfg.appid) { console.error('build output project.config.json missing appid'); process.exit(1); }
console.log('::add-mask::' + cfg.appid);
const keyPath = path.join(process.env.RUNNER_TEMP || '/tmp', 'private.key');
fs.writeFileSync(keyPath, key);
const project = new ci.Project({
  appid: cfg.appid, type: 'miniGame', projectPath, privateKeyPath: keyPath,
  ignores: ['node_modules/**/*'],
});
console.log('VERSION:', version);
await ci.upload({ project, version, desc: '小羊啃草 ' + version + ' Cocos重做版',
  setting: { es6: true, minify: true }, onProgressUpdate: console.log });
console.log('Upload done');
await ci.preview({ project, desc: '小羊啃草 ' + version + ' Cocos重做版',
  setting: { es6: true, minify: true }, qrcodeFormat: 'image',
  qrcodeOutputDest: 'preview-qr-cocos.jpg', onProgressUpdate: console.log });
console.log('Preview done');
