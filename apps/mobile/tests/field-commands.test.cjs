const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createHash, randomUUID} = require('node:crypto');
const {load, screenFixture, nodes, text} = require('./improvement-harness.cjs');

test('an ambiguous submission keeps its key across restart and isolates payload and identity', async () => {
  const saved = new Map();
  global.expo = {uuidv4: randomUUID, uuidv5: (s, ns) => createHash('sha256').update(ns+s).digest('hex')};
  const store = {getItem: async k => saved.get(k), setItem: async (k,v) => saved.set(k,v), removeItem: async k => saved.delete(k)};
  const reopen = () => load('src/storage/command-retry.ts', {'@react-native-async-storage/async-storage':store}).runRetryableCommand;
  const cmd = async (user, note, send) => reopen()({id:user,icdId:'icd'}, '/v/inspections', {note}, send);
  const sent = [];
  const send = async k => {sent.push(k); throw new TypeError('lost');};
  await assert.rejects(cmd('A','one',send), /lost/);
  await assert.rejects(cmd('A','two',send), /lost/);
  await assert.rejects(cmd('B','one',send), /lost/);
  await cmd('A','one',async k => sent.push(k));
  await cmd('A','one',async k => sent.push(k));
  assert.equal(sent[0], sent[3]);
  assert.equal(new Set(sent).size,4);
});

test('container lookup exposes total and opens a visit from the second page', async () => {
  const calls = [], detail = [];
  const f = screenFixture('src/features/containers/screens/ContainerSearchScreen.tsx',{
    '../api/container.api':{containerApi:{search:async (q, state, page = 1) => {
      calls.push([q,page]);
      return {data:[{id:'visit'+page,state:'IN_YARD',container:{containerNumber:'N'+page}}],meta:{total:31,totalPages:2}};
    }}},
    '@react-navigation/native':{useFocusEffect(){},useNavigation:()=>({navigate:(...args)=>detail.push(args)})},
  });
  nodes(f.render(), n=>n.type==='Field')[0].props.onChangeText('ms');
  nodes(f.render(), n=>n.props.title==='Tìm kiếm container')[0].props.onPress();
  let tree=await f.settle();
  assert.match(text(tree), /31/);
  nodes(tree,n=>n.props.title==='Trang sau')[0].props.onPress();
  tree=await f.settle();
  nodes(tree,n=>n.type==='TouchableOpacity')[0].props.onPress();
  assert.deepEqual(calls,[['MS',1],['MS',2]]);
  assert.equal(detail[0][1].visitId,'visit2');
});

test('field photo previews, retakes and retries the attachment independently of the committed operation', async () => {
  const attempts = [], picks = [];
  let photo = '', committed = false;
  const f = screenFixture('src/components/FieldPhoto.tsx', {
    './PrimaryButton': {PrimaryButton:'PrimaryButton'},
    './ScreenLayout': {Card:'Card',Notice:'Notice',useFieldStyles:()=>({})},
    '../services/api/api-client':{apiClient:{post:async (url, body) => {
      attempts.push([url,body.get('jpeg')]);
      if (attempts.length === 1) throw Error('lost');
      return {id:'image'};
    }}},
    'expo-image-picker':{
      requestCameraPermissionsAsync:async()=>({granted:true}),
      launchCameraAsync:async options => {picks.push(options);return {canceled:false,assets:[{base64:'/9j/'+picks.length}]};},
    },
  }, 'FieldPhoto');
  const render=()=>f.render({kind:'stripping',targetId:'booking',photo,committed,onChange:value=>{photo=value;}});
  const button=title=>nodes(render(),n=>n.props.title===title)[0];
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  button('Chụp ảnh').props.onPress(); await tick();
  assert.ok(picks[0].quality < 1 && picks[0].base64);
  assert.match(nodes(render(),n=>n.type==='Image')[0].props.source.uri,/jpeg;base64/);
  assert.equal(button('Lưu ảnh chứng từ'),undefined);
  button('Chụp lại').props.onPress(); await tick();
  committed = true;
  button('Lưu ảnh chứng từ').props.onPress(); await tick();
  assert.match(text(render()),/Nghiệp vụ đã hoàn tất/);
  button('Lưu ảnh chứng từ').props.onPress(); await tick();
  assert.deepEqual(attempts,[['/field-evidence/stripping/booking','/9j/2'],['/field-evidence/stripping/booking','/9j/2']]);
  assert.match(text(render()),/Máy chủ đã lưu/);
});

test('exact operational search sends state and number to the API before paginating candidates', async () => {
  const calls = [];
  const {exactVisits} = load('src/features/containers/api/container.api.ts',{'../../../services/api/api-client':{apiClient:{get:async path=>{
    const url = new URL(path,'https://fixture.invalid');
    calls.push(url.searchParams);
    return {data:[{id:'v'+calls.length}],meta:{totalPages:2}};
  }}}});
  const result = await exactVisits('CSQU3054383','IN_YARD');
  assert.deepEqual(result.data.map(row=>row.id),['v1','v2']);
  for (const query of calls) {
    assert.equal(query.get('state'),'IN_YARD');
    assert.equal(query.get('containerNumber'),'CSQU3054383');
  }
  assert.deepEqual(calls.map(q=>q.get('page')),['1','2']);
});
