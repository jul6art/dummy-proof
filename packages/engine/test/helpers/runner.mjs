// Stands for a runner of tests: `node runner.mjs <report> <tests> [failures] [errors] [skipped] [exit code]`.
import { writeFileSync } from 'node:fs';

const [, , report, tests, failures = '0', errors = '0', skipped = '0', exitCode = '0'] = process.argv;
const cases = [
  ...Array(Number(failures)).fill('<testcase><failure/></testcase>'),
  ...Array(Number(errors)).fill('<testcase><error/></testcase>'),
  ...Array(Number(skipped)).fill('<testcase><skipped/></testcase>'),
];
while (cases.length < Number(tests)) cases.push('<testcase/>');
writeFileSync(report, `<testsuites><testsuite>${cases.join('')}</testsuite></testsuites>`);
console.log(`${tests} tests`);
process.exitCode = Number(exitCode);
