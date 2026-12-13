import { expect, test, vi } from 'vitest';
import { prepareDeployment } from '../../scripts/ci/publish';

const setup = () => ({
    readRemoteHead: vi.fn(() => 'base'),
    commit: vi.fn(() => 'formatted'),
    push: vi.fn(),
});

test('skips stale formatting without creating or pushing any commit', () => {
    const publisher = setup();
    publisher.readRemoteHead.mockReturnValue('new human edit');
    expect(prepareDeployment('base', true, publisher)).toBeNull();
    expect(publisher.commit).not.toHaveBeenCalled();
    expect(publisher.push).not.toHaveBeenCalled();
});

test('deploys the validated SHA without a commit when formatting is unchanged', () => {
    const publisher = setup();
    expect(prepareDeployment('base', false, publisher)).toBe('base');
    expect(publisher.commit).not.toHaveBeenCalled();
    expect(publisher.push).not.toHaveBeenCalled();
});

test('publishes the formatted commit exactly once and deploys that version', () => {
    const publisher = setup();
    expect(prepareDeployment('base', true, publisher)).toBe('formatted');
    expect(publisher.push).toHaveBeenCalledExactlyOnceWith('formatted');
});

test('does not replay formatting if main advances while attempting to push', () => {
    const publisher = setup();
    publisher.readRemoteHead.mockReturnValueOnce('base').mockReturnValue('new human edit');
    publisher.push.mockImplementation(() => {
        throw new Error('non-fast-forward');
    });
    expect(prepareDeployment('base', true, publisher)).toBeNull();
    expect(publisher.commit).toHaveBeenCalledTimes(1);
    expect(publisher.push).toHaveBeenCalledTimes(1);
});

test('distinguishes an accepted but interrupted push from a real failure', () => {
    const accepted = setup();
    accepted.readRemoteHead.mockReturnValueOnce('base').mockReturnValue('formatted');
    const failed = setup();
    for (const publisher of [accepted, failed]) {
        publisher.push.mockImplementation(() => {
            throw new Error('connection interrupted');
        });
    }
    expect(prepareDeployment('base', true, accepted)).toBe('formatted');
    expect(() => prepareDeployment('base', true, failed)).toThrow('connection interrupted');
});
