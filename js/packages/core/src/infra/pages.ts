// What a host answers for the two infrastructure pages: the slow part once, then one look at it per filter, sort, and page.
import type { HubService } from "../hub.js";
import type { MetricData } from "../metrics/from-rollups.js";
import { hostsFiltered, hostsFound, type HostsModel } from "./hosts.js";
import { kubeFiltered, kubeFound, type KubeModel } from "./kube.js";
import { type HostsPage, hostsPageOf, INFRA_LIST_PARAMS, type KubePage, kubePageOf } from "./lists.js";

export type InfraPageName = "hosts" | "kubernetes";
type Params = Readonly<Record<string, string>>;

/** Everything read for a page; `infraPageOf` picks from it. */
export type InfraFound = { page: "hosts"; model: HostsModel } | { page: "kubernetes"; model: KubeModel };

/** The parameters that decide what is read, without those that only pick from it. */
export const infraReadParams = (p: Params): Record<string, string> => Object.fromEntries(Object.entries(p).filter(([k]) => !INFRA_LIST_PARAMS.includes(k)));

export const infraFound = (page: InfraPageName, d: MetricData, registry: readonly HubService[]): InfraFound =>
  page === "hosts" ? { page, model: hostsFound(d, registry) } : { page, model: kubeFound(d, registry) };

export const infraPageOf = (f: InfraFound, p: Params): HostsPage | KubePage =>
  f.page === "hosts" ? hostsPageOf(hostsFiltered(f.model, p), p) : kubePageOf(kubeFiltered(f.model, p), p);
