const assert = require('node:assert/strict');
const {inputList,inputRank,preferredInput}=require('../js/midi-inputs.js');
const virtual={id:'s',name:'Onscreen Keyboard'}, ble={id:'k',name:'KAWES'},
      generic={id:'other',name:'Keyboard'}, unplugged={state:'disconnected'};
const list=inputList({inputs:new Map([['s',virtual],['x',unplugged],['o',generic],['k',ble]])});
assert.deepEqual(list,[virtual,generic,ble]);
assert.deepEqual(inputList({inputs:{a:ble}}),[ble]);
assert.equal(inputRank({name:'On-screen Keyboard'}),0);
assert.equal(preferredInput(list),ble);
assert.equal(preferredInput(list,virtual,false),ble);
assert.equal(preferredInput(list,virtual,true),virtual);
assert.equal(preferredInput(list,{...virtual},true),virtual);
assert.equal(preferredInput(list,generic,false),generic);
assert.equal(preferredInput([virtual,generic]),generic);
assert.equal(preferredInput([virtual]),virtual);
assert.equal(preferredInput([],ble,true),undefined);
console.log('PASS: MIDI port preference, iOS virtual keyboard, manual selection and hot-plug');
