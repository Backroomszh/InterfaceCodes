interface FormatPublisher {
    readRemoteHead: () => string;
    commit: () => string;
    push: (commit: string) => void;
}

// Never transplant formatted blobs onto a newer commit. The caller must use a non-force push.
const prepareDeployment = (
    base: string,
    hasFormattingChanges: boolean,
    publisher: FormatPublisher,
): string | null => {
    if (publisher.readRemoteHead() !== base) {
        return null;
    }
    if (!hasFormattingChanges) {
        return base;
    }

    const commit = publisher.commit();
    try {
        publisher.push(commit);
    } catch (error) {
        const remote = publisher.readRemoteHead();
        if (remote === commit) {
            return commit; // The push succeeded even though the connection reported an error.
        }
        if (remote !== base) {
            return null; // A newer push gets its own deployment run.
        }
        throw error;
    }
    return commit;
};

export { prepareDeployment };
