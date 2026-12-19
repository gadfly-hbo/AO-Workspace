import { describe, expect, it } from 'vitest';
import {
  checkLocalGitCredentialHelper,
  extractHelperExecutable,
  parseCliArgs,
  parseSyncTargets,
  sshWithTailscaleWake,
  verifyFleet,
} from './verify-fleet.mjs';

describe('verify-fleet parseSyncTargets', () => {
  it('parses valid host:path targets and rejects option injection or control chars (HIGH-1)', () => {
    const raw = `
# remote targets
macbook:/Users/example/Dev/AO-Workspace
dev-box:/srv/ao-workspace
`;
    expect(parseSyncTargets(raw)).toEqual([
      { host: 'macbook', path: '/Users/example/Dev/AO-Workspace' },
      { host: 'dev-box', path: '/srv/ao-workspace' },
    ]);
    expect(() => parseSyncTargets('invalid-no-colon')).toThrow(/sync\.targets/);
    expect(() => parseSyncTargets('macbook:relative/path')).toThrow(/绝对路径/);
    expect(() => parseSyncTargets('-oProxyCommand=id:/repo')).toThrow(/非法/);
    expect(() => parseSyncTargets('host;id:/repo')).toThrow(/非法/);
    expect(() => parseSyncTargets('macbook:/repo\0bad')).toThrow(/控制字符/);
  });
});

describe('verify-fleet checkLocalGitCredentialHelper', () => {
  it('validates executable permission, quoted paths, and passes -C repoRoot (MEDIUM-1)', () => {
    expect(extractHelperExecutable('!"/opt/my bin/gh" auth git-credential')).toBe('/opt/my bin/gh');
    expect(extractHelperExecutable("!'/opt/my bin/gh' auth")).toBe('/opt/my bin/gh');

    const capturedArgs = [];
    const okRes = checkLocalGitCredentialHelper({
      repoRoot: '/tmp/my-repo',
      execRunner: (cmd, args) => {
        capturedArgs.push([cmd, args]);
        return {
          status: 0,
          stdout: [
            'credential.https://github.com.helper=',
            'credential.https://github.com.helper !"/opt/my bin/gh" auth git-credential',
            'credential.helper osxkeychain',
          ].join('\n'),
          stderr: '',
        };
      },
      isExecutableFn: (p) => p === '/opt/my bin/gh',
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.helpers).toHaveLength(2);
    expect(capturedArgs[0][1]).toContain('-C');
    expect(capturedArgs[0][1]).toContain('/tmp/my-repo');

    const nonExec = checkLocalGitCredentialHelper({
      execRunner: () => ({
        status: 0,
        stdout: 'credential.https://github.com.helper !/opt/homebrew/bin/gh auth git-credential\n',
        stderr: '',
      }),
      isExecutableFn: () => false,
    });
    expect(nonExec.ok).toBe(false);
    expect(nonExec.missing).toContain('/opt/homebrew/bin/gh');
  });
});

describe('verify-fleet sshWithTailscaleWake', () => {
  it('passes -- before host and returns immediately on first SSH success', () => {
    const calls = [];
    const res = sshWithTailscaleWake({
      host: 'macbook',
      remoteCmd: 'echo ok',
      retries: 2,
      execRunner: (cmd, args) => {
        calls.push([cmd, args]);
        return { status: 0, stdout: 'ok\n', stderr: '' };
      },
      sleepFn: () => {},
    });
    expect(res.ok).toBe(true);
    expect(res.stdout).toBe('ok\n');
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toContain('--');
    expect(() => sshWithTailscaleWake({ host: '-oEvil=1', remoteCmd: 'echo' })).toThrow(/非法/);
    expect(() => sshWithTailscaleWake({ host: 'macbook', remoteCmd: 'echo', retries: 0 })).toThrow(
      /retries/,
    );
  });

  it('resolves SSH alias via ssh -G -- before calling Tailscale ping and retries', () => {
    const calls = [];
    let sshAttempts = 0;
    const res = sshWithTailscaleWake({
      host: 'macbook',
      remoteCmd: 'echo hi',
      retries: 2,
      execRunner: (cmd, args) => {
        calls.push([cmd, args]);
        if (cmd === 'ssh' && args[0] === '-G') {
          expect(args[1]).toBe('--');
          return { status: 0, stdout: 'hostname 100.64.0.10\nuser example\n', stderr: '' };
        }
        if (cmd === 'ssh') {
          sshAttempts += 1;
          if (sshAttempts === 1) {
            return { status: 255, stdout: '', stderr: 'Connection timed out' };
          }
          return { status: 0, stdout: 'hi\n', stderr: '' };
        }
        if (cmd.includes('Tailscale')) {
          return { status: 0, stdout: 'pong from 100.64.0.10\n', stderr: '' };
        }
        return { status: 1, stdout: '', stderr: 'unexpected' };
      },
      sleepFn: () => {},
    });
    expect(res.ok).toBe(true);
    expect(res.attempts).toBe(2);
    expect(calls.some(([cmd, args]) => cmd.includes('Tailscale') && args.includes('100.64.0.10'))).toBe(
      true,
    );
  });

  it('returns failure cleanly when all retries fail', () => {
    const res = sshWithTailscaleWake({
      host: 'macbook',
      remoteCmd: 'echo hi',
      retries: 1,
      execRunner: (cmd, args) => {
        if (cmd === 'ssh' && args[0] === '-G') {
          return { status: 0, stdout: 'hostname 100.64.0.10\n', stderr: '' };
        }
        return { status: 255, stdout: '', stderr: 'timeout' };
      },
      sleepFn: () => {},
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('timeout');
  });
});

describe('verify-fleet verifyFleet', () => {
  const sha = 'a'.repeat(40);
  const otherSha = 'b'.repeat(40);
  const forbiddenGitWriteOps = new Set([
    'commit',
    'push',
    'pull',
    'fetch',
    'merge',
    'checkout',
    'reset',
    'clean',
    'rebase',
    'stash',
  ]);

  function makeRunner({
    originStdout = `${sha}\trefs/heads/main\n`,
    originStatus = 0,
    localBranch = 'main',
    localDirty = '',
    remoteSha = sha,
    remoteDirty = '',
    doctorOk = true,
    doctorStdout,
    realCheckOk = true,
    seenGitCmds = [],
  } = {}) {
    return (cmd, args) => {
      if (cmd === 'git') {
        for (const token of args) {
          if (forbiddenGitWriteOps.has(token)) {
            throw new Error(`forbidden git write op: ${token}`);
          }
        }
        seenGitCmds.push(args);
      }
      if (cmd === 'git' && args.includes('ls-remote')) {
        return { status: originStatus, stdout: originStdout, stderr: originStatus === 0 ? '' : 'net fail' };
      }
      if (cmd === 'git' && args.includes('--abbrev-ref')) {
        return { status: 0, stdout: `${localBranch}\n`, stderr: '' };
      }
      if (cmd === 'git' && args.includes('rev-parse')) {
        return { status: 0, stdout: `${sha}\n`, stderr: '' };
      }
      if (cmd === 'git' && args.includes('status')) {
        return { status: 0, stdout: localDirty, stderr: '' };
      }
      if (cmd === 'git' && args.includes('--get-regexp')) {
        return { status: 0, stdout: 'credential.helper osxkeychain\n', stderr: '' };
      }
      if (cmd === 'ssh') {
        if (args[0] === '-G') {
          return { status: 0, stdout: 'hostname 100.64.0.10\n', stderr: '' };
        }
        const remoteCmd = args[args.length - 1];
        if (remoteCmd.includes('"rev-parse","HEAD"')) {
          return {
            status: 0,
            stdout: JSON.stringify({
              sha: remoteSha,
              dirty_count: remoteDirty ? 1 : 0,
              branch: 'main',
            }),
            stderr: '',
          };
        }
        if (remoteCmd.includes('host-sync-doctor.mjs')) {
          return {
            status: doctorOk ? 0 : 1,
            stdout:
              doctorStdout ??
              JSON.stringify({
                ok: doctorOk,
                checks: [{ name: 'skill_sync', ok: doctorOk, detail: doctorOk ? 'ok' : 'drift' }],
              }),
            stderr: '/Users/secret/path traceback',
          };
        }
        if (remoteCmd.includes('verify_repository_boundary.py')) {
          return {
            status: 0,
            stdout: JSON.stringify({
              boundary_pass: realCheckOk,
              violations: realCheckOk ? 0 : 2,
              duckdb_available: realCheckOk,
              duckdb_version: realCheckOk ? '1.4.0' : null,
              doa_root_exists: realCheckOk,
            }),
            stderr: '',
          };
        }
      }
      return { status: 1, stdout: '', stderr: `unexpected: ${cmd} ${args.join(' ')}` };
    };
  }

  it('passes when origin, local, remote SHA match, dirty=0, doctor ok, real check ok, and executes zero git writes', () => {
    const seenGitCmds = [];
    const res = verifyFleet({
      repoRoot: '/repo',
      targets: [{ host: 'macbook', path: '/remote/repo' }],
      withRealCheck: true,
      execRunner: makeRunner({ seenGitCmds }),
      isExecutableFn: () => true,
      sleepFn: () => {},
    });
    expect(res.ok).toBe(true);
    expect(res.origin_sha).toBe(sha);
    expect(res.local.sha).toBe(sha);
    expect(res.local.dirty_count).toBe(0);
    expect(res.targets[0].ok).toBe(true);
    expect(res.targets[0].real_check.boundary_pass).toBe(true);
    expect(seenGitCmds.length).toBeGreaterThan(0);
  });

  it('fails on SHA mismatch, dirty trees, doctor failure/non-JSON, real check failure, invalid origin, and empty targets', () => {
    const badSha = verifyFleet({
      repoRoot: '/repo',
      targets: [{ host: 'macbook', path: '/remote/repo' }],
      execRunner: makeRunner({ remoteSha: otherSha }),
      isExecutableFn: () => true,
      sleepFn: () => {},
    });
    expect(badSha.ok).toBe(false);
    expect(badSha.targets[0].sha_match).toBe(false);

    const dirty = verifyFleet({
      repoRoot: '/repo',
      targets: [{ host: 'macbook', path: '/remote/repo' }],
      execRunner: makeRunner({ remoteDirty: 'M file.txt' }),
      isExecutableFn: () => true,
      sleepFn: () => {},
    });
    expect(dirty.ok).toBe(false);
    expect(dirty.targets[0].dirty_count).toBe(1);

    const doctorNonJson = verifyFleet({
      repoRoot: '/repo',
      targets: [{ host: 'macbook', path: '/remote/repo' }],
      execRunner: makeRunner({ doctorOk: false, doctorStdout: 'not-json' }),
      isExecutableFn: () => true,
      sleepFn: () => {},
    });
    expect(doctorNonJson.ok).toBe(false);
    expect(doctorNonJson.targets[0].doctor.ok).toBe(false);
    expect(doctorNonJson.targets[0].doctor.error).not.toContain('/Users/secret');

    const realFail = verifyFleet({
      repoRoot: '/repo',
      targets: [{ host: 'macbook', path: '/remote/repo' }],
      withRealCheck: true,
      execRunner: makeRunner({ realCheckOk: false }),
      isExecutableFn: () => true,
      sleepFn: () => {},
    });
    expect(realFail.ok).toBe(false);
    expect(realFail.targets[0].real_check.boundary_pass).toBe(false);
    expect(realFail.targets[0].real_check.violations).toBe(2);

    const badOrigin = verifyFleet({
      repoRoot: '/repo',
      targets: [{ host: 'macbook', path: '/remote/repo' }],
      execRunner: makeRunner({ originStdout: '' }),
      isExecutableFn: () => true,
      sleepFn: () => {},
    });
    expect(badOrigin.ok).toBe(false);
    expect(badOrigin.origin_sha).toBeNull();

    const wrongBranch = verifyFleet({
      repoRoot: '/repo',
      targets: [{ host: 'macbook', path: '/remote/repo' }],
      execRunner: makeRunner({ localBranch: 'feat/x', localDirty: 'M a.ts' }),
      isExecutableFn: () => true,
      sleepFn: () => {},
    });
    expect(wrongBranch.ok).toBe(false);
    expect(wrongBranch.local.ok).toBe(false);

    const emptyTargets = verifyFleet({
      repoRoot: '/repo',
      targets: [],
      execRunner: makeRunner(),
      isExecutableFn: () => true,
      sleepFn: () => {},
    });
    expect(emptyTargets.ok).toBe(false);
  });
});

describe('verify-fleet parseCliArgs', () => {
  it('parses flags strictly and rejects missing values, comment targets, or unknown flags', () => {
    const parsed = parseCliArgs([
      '--json',
      '--with-real-check',
      '--retries',
      '3',
      '--target',
      'macbook:/Users/example/AO',
    ]);
    expect(parsed.json).toBe(true);
    expect(parsed.withRealCheck).toBe(true);
    expect(parsed.retries).toBe(3);
    expect(parsed.targets).toEqual([{ host: 'macbook', path: '/Users/example/AO' }]);

    expect(() => parseCliArgs(['--retries', '0'])).toThrow(/retries/);
    expect(() => parseCliArgs(['--target'])).toThrow(/缺少有效取值/);
    expect(() => parseCliArgs(['--target', '# comment'])).toThrow(/无有效目标/);
    expect(() => parseCliArgs(['--bogus'])).toThrow(/未知参数/);
  });
});
