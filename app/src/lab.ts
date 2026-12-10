import { createContext, useContext } from "react";
import type { Status } from "./api";

/** `rev` bumps on every file change so views refetch; `status` = models + providers; `go` navigates. */
export const Lab = createContext<{ rev: number; status: Status | null; go: (hash: string) => void }>({ rev: 0, status: null, go: () => {} });
export const useLab = () => useContext(Lab);
