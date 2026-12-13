import { expect, test, vi } from 'vitest';
import { prepareDeployment } from '../../scripts/ci/publish';

const setup = () => ({
    readRemoteHead: vi.fn(async () => 'base'),
    commit: vi.fn(async () => 'formatted'),
    push: vi.fn(),
});

test('skips stale formatting without creating or pushing any commit', async () => {
    const publisher = setup();
    publisher.readRemoteHead.mockResolvedValue('new human edit');
    expect(await prepareDeployment('base', true, publisher)).toBeNull();
    expect(publisher.commit).not.toHaveBeenCalled();
    expect(publisher.push).not.toHaveBeenCalled();
});

test('deploys the validated SHA without a commit when formatting is unchanged', async () => {
    const publisher = setup();
    expect(await prepareDeployment('base', false, publisher)).toBe('base');
    expect(publisher.commit).not.toHaveBeenCalled();
    expect(publisher.push).not.toHaveBeenCalled();
});

test('publishes the formatted commit exactly once and deploys that version', async () => {
    const publisher = setup();
    expect(await prepareDeployment('base', true, publisher)).toBe('formatted');
    expect(publisher.push).toHaveBeenCalledExactlyOnceWith('formatted');
});

test('does not replay formatting if main advances while attempting to push', async () => {
    const publisher = setup();
    publisher.readRemoteHead.mockResolvedValueOnce('base').mockResolvedValue('new human edit');
    publisher.push.mockImplementation(() => {
        throw new Error('non-fast-forward');
    });
    expect(await prepareDeployment('base', true, publisher)).toBeNull();
    expect(publisher.commit).toHaveBeenCalledTimes(1);
    expect(publisher.push).toHaveBeenCalledTimes(1);
});

test('distinguishes an accepted but interrupted push from a real failure', async () => {
    const accepted = setup();
    accepted.readRemoteHead.mockResolvedValueOnce('base').mockResolvedValue('formatted');
    const failed = setup();
    for (const publisher of [accepted, failed]) {
        publisher.push.mockImplementation(() => {
            throw new Error('connection interrupted');
        });
    }
    expect(await prepareDeployment('base', true, accepted)).toBe('formatted');
    await expect(prepareDeployment('base', true, failed)).rejects.toThrow('connection interrupted');
});
