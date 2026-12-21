// Downloads Clarity and its libraries from Maven Central and compiles the replay reader. Needs a JDK 21+.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const libDir = join(here, 'lib');
const jars = [
  'com/skadistats/clarity/5.0.2/clarity-5.0.2.jar',
  'com/skadistats/clarity-protobuf/7.1/clarity-protobuf-7.1.jar',
  'org/xerial/snappy/snappy-java/1.1.10.7/snappy-java-1.1.10.7.jar',
  'it/unimi/dsi/fastutil-core/8.5.12/fastutil-core-8.5.12.jar',
  'org/slf4j/slf4j-api/2.0.17/slf4j-api-2.0.17.jar',
  'org/slf4j/slf4j-nop/2.0.16/slf4j-nop-2.0.16.jar',
];

mkdirSync(libDir, { recursive: true });
const files = [];
for (const path of jars) {
  const res = await fetch(`https://repo1.maven.org/maven2/${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const file = join(libDir, path.split('/').pop());
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  files.push(file);
}

const sources = ['Positions.java', 'LaneWards.java', 'GameTime.java'].map((name) => join(here, name));
const javac = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'javac') : 'javac';
execFileSync(javac, ['-proc:full', '-cp', files.join(delimiter), '-d', join(here, 'out'), ...sources], {
  stdio: 'inherit',
});
console.log('Replay reader ready.');
