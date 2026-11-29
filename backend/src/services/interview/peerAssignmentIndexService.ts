import PeerAssignment from "../../models/interview/PeerAssignment";

function isNamespaceNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 26
  );
}

export async function ensurePeerAssignmentIndexes() {
  const collection = PeerAssignment.collection;
  const roomIdIndexOptions = {
    unique: true,
    sparse: true,
    name: "roomId_1_sparse",
  };
  let indexes;

  try {
    indexes = await collection.indexes();
  } catch (error) {
    if (!isNamespaceNotFound(error)) {
      throw error;
    }

    await collection.createIndex({ roomId: 1 }, roomIdIndexOptions);
    return;
  }

  const roomIdIndex = indexes.find(
    (index) =>
      Object.keys(index.key).length === 1 &&
      index.key.roomId === 1 &&
      index.unique === true,
  );

  if (
    roomIdIndex?.sparse === true &&
    roomIdIndex.name === roomIdIndexOptions.name
  ) {
    return;
  }

  if (roomIdIndex?.name) {
    await collection.dropIndex(roomIdIndex.name);
  }

  await collection.createIndex({ roomId: 1 }, roomIdIndexOptions);
}
