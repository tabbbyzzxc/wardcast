// The few protobuf wire features the probe needs, so no schema library is required.

function varint(value) {
  const bytes = [];
  let v = BigInt(value);
  do {
    const byte = Number(v & 0x7fn);
    v >>= 7n;
    bytes.push(v > 0n ? byte | 0x80 : byte);
  } while (v > 0n);
  return Buffer.from(bytes);
}

export const uintField = (field, value) => Buffer.concat([varint(field << 3), varint(value)]);

export function fixed64Field(field, value) {
  const data = Buffer.alloc(8);
  data.writeBigUInt64LE(BigInt(value));
  return Buffer.concat([varint((field << 3) | 1), data]);
}

/** Returns { fieldNumber: value }. Numbers are BigInt, nested messages and strings are Buffers. */
export function decode(buffer) {
  const fields = {};
  let at = 0;

  const readVarint = () => {
    let value = 0n;
    let shift = 0n;
    let byte;
    do {
      byte = buffer[at++];
      value |= BigInt(byte & 0x7f) << shift;
      shift += 7n;
    } while (byte & 0x80);
    return value;
  };

  while (at < buffer.length) {
    const key = Number(readVarint());
    const field = key >> 3;
    const type = key & 7;
    if (type === 0) fields[field] = readVarint();
    else if (type === 1) {
      fields[field] = buffer.readBigUInt64LE(at);
      at += 8;
    } else if (type === 2) {
      const length = Number(readVarint());
      fields[field] = buffer.subarray(at, at + length);
      at += length;
    } else if (type === 5) {
      fields[field] = BigInt(buffer.readUInt32LE(at));
      at += 4;
    } else throw new Error(`unsupported wire type ${type}`);
  }
  return fields;
}
