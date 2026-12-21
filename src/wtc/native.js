import { types } from 'node:util';
import { URL, URLSearchParams } from 'node:url';
import { invalid } from './civil-day.js';

// Internal slots survive replacement of the prototype. Use native brand
// checks only. Symbol.toStringTag and host property reads can run user code.
const special = [
  types.isArgumentsObject,
  types.isAnyArrayBuffer,
  types.isArrayBufferView,
  types.isBoxedPrimitive,
  types.isDate,
  types.isExternal,
  types.isGeneratorObject,
  types.isMap,
  types.isMapIterator,
  types.isModuleNamespaceObject,
  types.isNativeError,
  types.isPromise,
  types.isRegExp,
  types.isSet,
  types.isSetIterator,
  types.isWeakMap,
  types.isWeakSet,
];

export function plain(value) {
  if (types.isProxy(value) || special.some((check) => check(value))) return false;
  const proto = Object.getPrototypeOf(value);
  if (!proto || types.isProxy(proto)) return proto === null && !Array.isArray(value);
  const ctor = Object.getOwnPropertyDescriptor(proto, 'constructor')?.value;
  const expected = Array.isArray(value) ? Array : Object;
  return (
    typeof ctor === 'function' &&
    !types.isProxy(ctor) &&
    Object.getOwnPropertyDescriptor(ctor, 'prototype')?.value === proto &&
    Function.prototype.toString.call(ctor) === Function.prototype.toString.call(expected)
  );
}

// Probe intrinsic slots without walking children, serializing a module or
// calling any property on the supplied value. The private name conversion
// aborts after the WebAssembly brand check and before copying section data.
const stop = {
  toString() {
    throw invalid;
  },
};
const brands = [
  WeakRef.prototype.deref,
  function registry() {
    FinalizationRegistry.prototype.unregister.call(this, stop);
  },
  function module() {
    if (typeof WebAssembly === 'undefined') throw new TypeError();
    WebAssembly.Module.customSections(this, stop);
  },
  Object.getOwnPropertyDescriptor(URL.prototype, 'protocol').get,
  Object.getOwnPropertyDescriptor(URLSearchParams.prototype, 'size').get,
];
function hasNativeBrand(value) {
  for (const read of brands) {
    try {
      read.call(value);
      return true;
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
  }
  return false;
}

function unsupported(value) {
  return !plain(value) || (!Array.isArray(value) && hasNativeBrand(value));
}

// JavaScript only exposes non-enumerable names in bulk. Check visible
// width before requesting the complete ordered list. Avoid retaining a
// list at every depth for records wider than the remaining node budget.
function fits(obj, remaining) {
  for (const key in obj) {
    if (Object.hasOwn(obj, key) && --remaining < 0) return false;
  }
  return true;
}

function* members(obj, remaining) {
  const array = Array.isArray(obj);
  let count = 0;
  if (array) {
    for (; count < obj.length; count++) yield [count, Object.getOwnPropertyDescriptor(obj, count)];
  }
  if (!array && fits(obj, remaining)) {
    for (const key of Reflect.ownKeys(obj)) {
      if (typeof key !== 'string') throw invalid;
      yield [key, Object.getOwnPropertyDescriptor(obj, key)];
    }
    return;
  }
  // Array entries have already been visited by index. An over-wide
  // record will hit a guard during incremental traversal.
  for (const key in obj) {
    if (!Object.hasOwn(obj, key)) continue;
    if (array) {
      if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= count) throw invalid;
    } else {
      count++;
      yield [key, Object.getOwnPropertyDescriptor(obj, key)];
    }
  }
  if (Reflect.ownKeys(obj).length !== count + (array ? 1 : 0)) throw invalid;
}

export const native = Object.freeze({ members, unsupported, isUint8Array: types.isUint8Array });
