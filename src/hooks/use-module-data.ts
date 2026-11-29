"use client";

import { useEffect } from "react";

import { loadChangeOrders, useChangeOrders } from "@/data/change-orders";
import { loadDiary, useDiary } from "@/data/diary";
import { useData } from "@/data/store";

/** Load the diary for the current project (after project data, so author names resolve). */
export function useDiaryData() {
  const projectId = useData((s) => s.projectId);
  const ready = useData((s) => s.ready);
  useEffect(() => {
    if (ready) void loadDiary(projectId, { quiet: true });
  }, [projectId, ready]);
  return useDiary((s) => (s.projectId === projectId ? s.status : "loading"));
}

export function useChangeOrderData() {
  const projectId = useData((s) => s.projectId);
  const ready = useData((s) => s.ready);
  useEffect(() => {
    if (ready) void loadChangeOrders(projectId, { quiet: true });
  }, [projectId, ready]);
  return useChangeOrders((s) => (s.projectId === projectId ? s.status : "loading"));
}
