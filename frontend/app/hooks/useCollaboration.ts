"use client";

import { useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";
import { API_BASE_URL } from "@/app/lib/auth";

type Collaborator = {
  userId: string;
  username: string;
};

type FileSaveStatus = {
  fileId: string;
  status: "saving" | "saved" | "failed";
};

export function useCollaboration(projectId: string | null, username: string) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [connected, setConnected] = useState(false);
  const [projectJoined, setProjectJoined] = useState(false);
  const [fileSaveStatus, setFileSaveStatus] = useState<FileSaveStatus | null>(
    null,
  );

  useEffect(() => {
    if (!projectId) return;

    const newSocket = io(API_BASE_URL, {
      autoConnect: true,
      withCredentials: true,
    });

    newSocket.on("connect", () => {
      setSocket(newSocket);
      setConnected(true);
      setProjectJoined(false);

      newSocket.emit("join-project", {
        projectId,
        username,
      });
    });

    newSocket.on("disconnect", () => {
      setSocket((currentSocket) =>
        currentSocket === newSocket ? null : currentSocket,
      );
      setConnected(false);
      setProjectJoined(false);
    });

    newSocket.on("project-members", (members: Collaborator[]) => {
      setCollaborators(members);
      setProjectJoined(true);
    });

    newSocket.on(
      "save-status",
      (data: { projectId: string; fileId: string; status: FileSaveStatus["status"] }) => {
        if (data.projectId !== projectId) return;

        setFileSaveStatus({
          fileId: data.fileId,
          status: data.status,
        });
      },
    );

    newSocket.on("user-joined", (user: Collaborator) => {
      setCollaborators((previous) => {
        const exists = previous.some((member) => member.userId === user.userId);

        return exists ? previous : [...previous, user];
      });
    });

    newSocket.on("user-left", (user: Collaborator) => {
      setCollaborators((previous) =>
        previous.filter((member) => member.userId !== user.userId),
      );
    });

    return () => {
      newSocket.emit("leave-project");
      newSocket.disconnect();
      setCollaborators([]);
      setConnected(false);
      setFileSaveStatus(null);
    };
  }, [projectId, username]);

  

  return {
    socket,
    collaborators,
    connected,
    projectJoined,
    fileSaveStatus,
  };
  
}
