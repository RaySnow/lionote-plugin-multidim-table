import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { chromium } from 'playwright-core';

const project = dirname(fileURLToPath(import.meta.url));
// 默认只模拟公开的页面接口。传入宿主目录时用实际 host.html 和 sdk.js 重跑同一组用例。
function testSdk() {
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const pending = new Map();
  let nextId = 0;
  window.addEventListener('message', ({ source, data }) => {
    if (source !== parent) return;
    if (data.theme) {
      const root = document.documentElement;
      root.lang = data.theme.lang;
      root.style.colorScheme = data.theme.mode;
      for (const [key, value] of Object.entries(data.theme.css)) {
        root.style.setProperty('--ln-' + key, value);
      }
      resolveReady();
      window.dispatchEvent(new Event('lionote-theme'));
      return;
    }
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (data.error) request.reject(Object.assign(new Error(data.error), { code: data.code }));
    else request.resolve(data.value);
  });
  window.lionote = {
    ready,
    async call(method, value = null) {
      await ready;
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        parent.postMessage({ id, method, value }, '*');
      });
    },
  };
}

function testHost() {
  const frame = document.querySelector('iframe');
  window.applyPluginTheme = theme => frame.contentWindow.postMessage({ theme }, '*');
  window.mountPlugin = async (html, token, theme) => {
    await window.invoke('lionotePage', token, '@ready');
    window.addEventListener('message', async ({ source, data }) => {
      if (source !== frame.contentWindow) return;
      const result = await window.invoke('lionotePage', token, data.method, data.value);
      source.postMessage({ id: data.id, ...result }, '*');
    });
    frame.onload = () => window.applyPluginTheme(theme);
    frame.srcdoc = html;
  };
}

const hostDirectory = process.argv[2] && resolve(process.argv[2]);
const host = hostDirectory
  ? readFileSync(join(hostDirectory, 'host.html'), 'utf8')
  : `<!doctype html><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style>
    <iframe sandbox="allow-scripts"></iframe><script>(${testHost})();</script>`;
const sdk = hostDirectory ? readFileSync(join(hostDirectory, 'sdk.js'), 'utf8') : `(${testSdk})();`;
const zipManifest = JSON.parse(readFileSync(join(project, 'manifest.json'), 'utf8'));
const archive = unzipSync(readFileSync(join(project, `${zipManifest.id}-${zipManifest.version}.zip`)));
const manifest = JSON.parse(strFromU8(archive['manifest.json']));
assert.deepEqual(manifest, zipManifest);
assert.equal(manifest.id, 'studio.multidim-table');
assert.equal(manifest.version, JSON.parse(readFileSync(join(project, 'package.json'), 'utf8')).version);
assert.deepEqual(manifest.permissions.toSorted(), ['blocks.commit','blocks.read']);
assert.deepEqual(Object.keys(archive).sort(), ['index.html','manifest.json']);
assert.deepEqual(manifest.platforms, ['windows']);
assert.equal(manifest.network.enabled, false);
assert.equal(manifest.contributions.length, 1);
assert.equal(manifest.contributions[0].slot, 'editor.block');
assert.equal(manifest.contributions[0].type, 'database');
const raw = strFromU8(archive[manifest.views[0].entry]);
assert.equal(raw, readFileSync(join(project, 'index.html'), 'utf8'));
assert.match(raw, /<head>/);
assert.doesNotMatch(raw, /<script[^>]+src=|<link[^>]+href=|lionote-page-layout/i);
const html = raw.replace('<head>', () => '<head><script>' + sdk + '</script>');

const light = {lang:'zh-CN',mode:'light',css:{
  bg:'#ffffff',panel:'#fafafa',border:'#eeeff0',text:'#17191c',accent:'#16181a',
  size:'16px',font:'Microsoft YaHei UI',
}};
function theme(update,mode='light',lang='zh-CN'){
  return {lang,mode,css:{...light.css,...update}};
}
const themes={
  light,
  dark:theme({bg:'#202020',panel:'#171717',text:'#eaeaea',border:'#383838',accent:'#97bdff'},'dark'),
  eyes:theme({bg:'#faf3e2',panel:'#f4ebd8',text:'#302b22',border:'#e6decf',accent:'#353022'}),
  contrast:theme({panel:'#272236',accent:'#ead563'}),
  inverted:theme({bg:'#1a1c20',panel:'#fff4d5',text:'#efefef',border:'#444444',accent:'#5785ea'},'dark'),
  custom:theme({panel:'#cee7d8',accent:'#43795b'}),
};
function sample(){
  const statuses=['待写','写作中','已发布'];
  const channels=['读书笔记','城市漫步','生活随笔'];
  return {title:'选题管理',primaryFieldId:'topic',other:{previous:1},fields:[
    {id:'topic',name:'选题',type:'text'},
    {id:'status',name:'状态',type:'singleSelect',options:statuses.map((name,i)=>({id:'s'+i,name}))},
    {id:'channel',name:'栏目',type:'singleSelect',options:channels.map((name,i)=>({id:'c'+i,name}))},
    {id:'date',name:'发布日期',type:'date'},
    {id:'words',name:'字数',type:'number'},
    {id:'proof',name:'已校对',type:'checkbox'},
  ],views:[{id:'grid',kind:'grid',filter:null,sort:null},{id:'board',kind:'kanban',groupBy:'status',filter:null,sort:null}],
  records:[
    ['三月的窗边书单',2,0,'02',1680],['沿着梧桐路找旧书店',2,1,'05',2140],
    ['把春天收进一页手帐',1,2,'09',1250],['重读《城南旧事》',1,0,'12',960],
    ['河畔散步，去看第一棵玉兰',0,1,'16'],['在早市吃一碗春天',1,2,'19',780],
    ['从一本书出发的周末旅行',0,0,'23'],['老街的六扇窗',0,1,'27'],
  ].map(([topic,status,channel,day,words],i)=>({id:'r'+i,cells:{topic,status:'s'+status,channel:'c'+channel,date:'2027-03-'+day,...(words?{words}:{}),proof:i<2}}))};
}

const browser=await chromium.launch({channel:process.env.PLUGIN_TEST_BROWSER??'chrome'});
try{
  const context=await browser.newContext({offline:true,viewport:{width:960,height:594}});
  const errors=[], calls=[];
  context.on('request',r=>{if(/^https?:/.test(r.url())) errors.push('外部请求 '+r.url())});
  let page, frame, saved, failRead=false, failWrite=false;
  const writes=()=>calls.filter(x=>x.method==='blocks.commit');
  const loc=selector=>frame.locator(selector);
  const act=name=>loc('[data-action="'+name+'"]');
  const cell=(row,field)=>loc('[data-row="'+row+'"][data-field="'+field+'"]');
  const col=key=>loc('[data-group="'+key+'"]');
  const card=id=>loc('.board-item[data-row="'+id+'"] .board-card');
  const dlg=()=>loc('dialog[open]').last();
  const press=async text=>dlg().getByRole('button',{name:text,exact:true}).click();
  const snap=async name=>{
    if(!process.env.PLUGIN_QA_OUTPUT)return;
    if(!['cancel-drag','drop','empty-drop'].includes(name))await page.mouse.move(0,0);
    await page.screenshot({path:join(process.env.PLUGIN_QA_OUTPUT,name+'.png')});
  };
  async function open(data, style=light){
    await page?.close();
    saved=data;
    page=await context.newPage();
    page.setDefaultTimeout(4200);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    page.on('websocket',s=>errors.push(s.url()));
    await page.exposeFunction('invoke',async(handler,token,method,value)=>{
      assert.equal(handler,'lionotePage');
      assert.equal(token,'block-test');
      if(method==='@ready')return {value:null};
      assert.ok(manifest.permissions.includes(method));
      calls.push({method,value});
      if(method==='blocks.read'){
        assert.equal(value,null);
        if(failRead){failRead=false;return {error:'读取失败',code:'OPERATION_FAILED'}}
        return {value:saved};
      }
      await new Promise(r=>setTimeout(r,50));
      if(failWrite){failWrite=false;return {error:'保存未确认',code:'OPERATION_FAILED'}}
      const envelope={type:'test:studio.multidim-table/database',schemaVersion:1,instanceId:'a'.repeat(36),...value};
      assert.ok(Buffer.from(JSON.stringify(envelope)).toString('base64').length<=28672);
      saved=value.data;
      return {value:null};
    });
    await page.goto('data:text/html;base64,'+Buffer.from(host).toString('base64'));
    await page.evaluate(({html,style})=>{
      window.flutter_inappwebview={callHandler:window.invoke};
      window.mountPlugin(html,'block-test',style);
    },{html,style});
    frame=page.frameLocator('iframe');
    await loc('[data-action="save"]:visible,#notice:not(:empty):visible').first().waitFor();
  }
  async function applyTheme(style){
    await page.evaluate(t=>window.applyPluginTheme(t),style);
    await loc('html').evaluate(async (el,bg)=>{
      for(let i=0;i<30;i++){
        if(el.style.getPropertyValue('--ln-bg')===bg)return;
        await new Promise(r=>setTimeout(r,15));
      }
      throw Error('主题切换未完成');
    },style.css.bg);
  }
  async function commit(){
    const n=writes().length;
    await act('save').click();
    await loc('#notice').filter({hasText:/已保存|Saved to note/}).waitFor();
    assert.equal(writes().length,n+1);
    return writes().at(-1).value;
  }
  async function grab(from,to,abort=false){
    const a=await card(from).boundingBox(),b=await col(to).boundingBox();
    assert(a&&b);
    await page.mouse.move(a.x+30,a.y+13);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width/2,b.y+b.height-28,{steps:12});
    await loc('.drop-slot').waitFor({state:'attached'});
    await snap(abort?'cancel-drag':'drop');
    if(abort)await page.keyboard.press('Escape');
    await page.mouse.up();
    await loc('.drag-preview').waitFor({state:'detached'});
    assert.equal(await loc('.drop-slot').count(),0);
  }
  await open(null);
  await snap('empty');
  assert.equal(await loc('tbody tr').count(),0);
  await act('add-record').click();
  const input=dlg().locator('[data-field="topic"]');
  await input.fill('中文输入草稿');
  await input.evaluate(n=>n.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true})));
  for(const style of Object.values(themes)){
    await applyTheme(style);
    assert.equal(await input.inputValue(),'中文输入草稿');
    assert(await input.evaluate(n=>n===document.activeElement));
  }
  await page.keyboard.press('Escape');
  await dlg().waitFor({state:'hidden'});
  assert.equal(writes().length,0);
  await act('add-record').click();
  await input.fill('首条记录');
  await dlg().locator('select').first().selectOption({index:1});
  await press('添加');
  await loc('tbody tr').first().waitFor();
  assert.equal(writes().length,0);
  const first=await commit();
  assert.equal(first.data.records.length,1);
  assert.equal(first.fallback.rows[0][0],'首条记录');
  await open(saved);
  await act('board').click();
  await card(saved.records[0].id).waitFor();
  console.log('空表、新建、取消、输入法、切换主题保留草稿、显式提交后重开通过');
  await open(sample());
  await act('grid').waitFor();
  for(const [key,style] of Object.entries(themes)){
    await applyTheme(style);
    await snap('grid-'+key);
    await act('board').click();
    await loc('.table-board').waitFor();
    assert.equal(await loc('.board-item').count(),8);
    await snap('board-'+key);
    await act('grid').click();
  }
  await applyTheme(light);
  await cell('r0','topic').click();
  await loc('.g-inline').fill('临时输入');
  await page.keyboard.press('Escape');
  assert.equal(await cell('r0','topic').textContent(),'三月的窗边书单');
  await cell('r1','topic').click();
  await loc('.g-inline').fill('旧书店 <春>');
  await act('board').click();
  assert.match(await card('r1').innerText(), /旧书店 <春>/);
  await grab('r2','s0',true);
  assert.equal(await col('s1').locator('[data-row="r2"]').count(),1);
  await grab('r2','s0');
  await col('s0').locator('[data-row="r2"]').waitFor();
  await act('grid').click();
  assert.match(await cell('r2','status').innerText(),/待写/);
  await cell('r2','proof').click();
  await cell('r4','words').click();
  await loc('.g-inline').fill('0');
  await page.keyboard.press('Enter');
  await cell('r2','status').click();
  await dlg().getByText('已发布',{exact:true}).first().click();
  await cell('r1','date').click();
  await dlg().locator('input[type=date]').fill('2028-02-29');
  await press('确定');
  await act('filter').click();
  await dlg().locator('select').last().selectOption('s2');
  await snap('filter');
  await press('应用');
  assert.equal(await loc('tbody tr').count(),3);
  await act('sort').click();
  await dlg().locator('select').first().selectOption('words');
  await dlg().locator('select').last().selectOption('desc');
  await press('应用');
  assert.match(await loc('tbody tr').first().innerText(), /旧书店/);
  assert.match(await act('clear-filter').innerText(), /已发布/);
  assert.match(await act('clear-sort').innerText(), /字数/);
  const label=loc('th[aria-sort] button span').first();
  assert(await label.evaluate(n=>n.clientWidth>=n.scrollWidth-1));
  await snap('sorted');
  await act('board').click();
  assert.equal(await loc('.board-item').count(),8);
  await act('group').selectOption('channel');
  await col('c2').locator('[data-row="r2"]').waitFor();
  await card('r2').click();
  await snap('record');
  await page.keyboard.press('Escape');
  await dlg().waitFor({state:'hidden'});
  await act('grid').click();
  const before=writes().length;
  failWrite=true;
  await act('save').evaluate(b=>{b.click();b.click()});
  const retry=loc('#notice').getByRole('button',{name:/重试/});
  await retry.waitFor();
  assert.equal(writes().length,before+1);
  await snap('retry');
  await retry.click();
  await loc('#notice').filter({hasText:'已保存'}).waitFor();
  assert.equal(writes().length,before+2);
  assert.deepEqual(writes().at(-1).value,writes().at(-2).value);
  const last=writes().at(-1).value;
  assert.deepEqual(last.data.records.map(r=>r.id),sample().records.map(r=>r.id));
  assert.equal(last.data.records[4].cells.words,0);
  assert.equal(last.data.records[1].cells.date,'2028-02-29');
  assert.equal(last.data.records[2].cells.proof,true);
  assert.equal(last.data.records[2].cells.status,'s2');
  assert.deepEqual(last.data.other,{previous:1});
  assert.equal(last.fallback.recordCount,8);
  assert.equal(last.fallback.headers.length,6);
  assert.equal(last.fallback.rows.length,3);
  assert.equal(last.fallback.rows[1][0],'旧书店 <春>');
  await open(saved);
  assert.equal(await loc('tbody tr').count(),3);
  await act('board').click();
  assert.equal(await act('group').inputValue(),'channel');
  await act('grid').click();
  await act('clear-filter').click();
  await act('clear-sort').click();
  assert.equal(await loc('tbody tr').count(),8);
  assert.equal(await loc('.g-condition').count(),0);
  console.log('五类单元格、筛选排序、分组、跨列拖动/取消、无重复保存和失败重试通过');
  // 字段删改、单选选项删除与无分组恢复。
  await open(null);
  await act('add-field').click();
  await dlg().locator('input').first().fill('篇幅');
  await dlg().locator('select').selectOption('number');
  await press('确定');
  await act('add-record').click();
  await dlg().locator('[data-field="topic"]').fill('示例');
  await dlg().locator('[data-field="status"]').selectOption('writing');
  await dlg().locator('input[type="number"]').fill('-1.25');
  await press('添加');
  await loc('tbody tr').waitFor();
  assert.match(await loc('tbody tr').first().innerText(),/-1.25/);
  const header=name=>loc('th button').filter({hasText:name});
  await header('状态').click();
  await dlg().locator('.g-option-row').nth(1).locator('button').click();
  await press('确定');
  await press('取消');
  await loc('.g-panel[open]').waitFor();
  await page.keyboard.press('Escape');
  await loc('dialog[open]').waitFor({state:'hidden'});
  assert.match(await loc('tbody tr').first().innerText(),/写作中/);
  await header('状态').click();
  await press('删除字段');
  await press('删除');
  await header('状态').waitFor({state:'detached'});
  await act('board').click();
  await act('add-field').click();
  await dlg().locator('input').first().fill('新阶段');
  await dlg().locator('.g-option-row input').first().fill('完成');
  await press('确定');
  await loc('.board-card').first().waitFor();
  const state=await commit();
  assert.equal('status' in state.data.records[0].cells,false);
  assert.equal(state.data.views.find(v=>v.kind==='kanban').groupBy,state.data.fields.at(-1).id);
  console.log('新增字段、取消删除选项、删除字段清理、看板重新建立分组通过');

  const table=sample();
  table.records=table.records.slice(0,2);
  await open(table);
  await act('board').click();
  const move=loc('.board-item[data-row="r1"] .board-move');
  await move.focus();
  await page.keyboard.press('Enter');
  await dlg().locator('select').first().selectOption('s1');
  await press('移动');
  await col('s1').locator('[data-row="r1"]').waitFor();
  await grab('r0','s0');
  await col('s0').locator('[data-row="r0"]').waitFor();
  await act('grid').click();
  await act('filter').click();
  await dlg().locator('select').last().selectOption('s2');
  await press('应用');
  await frame.getByRole('button',{name:'清除筛选',exact:true}).click();
  const savedMove=await commit();
  assert.deepEqual(savedMove.data.records.map(r=>r.cells.status),['s0','s1']);
  await open(savedMove.data);
  assert.match(await cell('r0','status').innerText(),/待写/);
  await act('board').focus();
  await applyTheme(themes.eyes);
  assert.ok(await act('board').evaluate(el=>el===document.activeElement));
  await open(sample(),theme({size:'22px'},'light','en-US'));
  for(const width of [320,380,736,960]){
    await page.setViewportSize({width,height:420});
    for(const view of ['grid','board']){
      await act(view).click();
      const excess=await loc('html').evaluate(el=>el.scrollWidth-el.clientWidth);
      assert(excess<=1,'页面横向溢出 '+view+' '+width+' '+excess);
      if(width===380)await snap('narrow-'+view);
    }
  }
  console.log('键盘移动、空列拖动、空筛选恢复、英文大字与窄屏通过');
  const count=writes().length;
  failRead=true;
  await open(sample());
  await loc('#notice button').click();
  await cell('r0','topic').waitFor();
  const invalid=sample();
  invalid.records[0].cells.date='2027-02-29';
  await open(invalid);
  await loc('#notice button').waitFor();
  assert.equal(await act('save').count(),0);
  const huge=sample();
  huge.records.at(-1).cells.topic='超'.repeat(8000);
  await open(huge);
  await act('save').click();
  await loc('#notice').filter({hasText:'28 KiB'}).waitFor();
  assert.equal(writes().length,count);
  await cell('r7','topic').click();
  await loc('.g-inline').fill('缩短后的标题');
  await page.keyboard.press('Enter');
  await commit();
  assert.equal(saved.records.at(-1).cells.topic,'缩短后的标题');
  console.log('读取重试、非法日期保护、28 KiB 上限与修正草稿通过');
  assert.deepEqual(errors,[]);
  console.log('通过',hostDirectory?'宿主 SDK':'独立预览',manifest.id,manifest.version);
} finally { await browser.close() }
