export interface TargetProfile {
  id: string
  name: string
  url: string
  token: string
  lastConnected?: string
}

export interface User {
  id: number
  username: string
  email: string
  description: string | null
  superadmin: boolean
  status: string
  creation_date: string
  last_connection_date: string | null
  // Only returned by GET /users, to superadmins or for one's own row
  api_token?: string | null
  /** Own zPod quota: null follows ff_max_zpods_per_user, 0 no limit */
  max_zpods?: number | null
}

export interface UserWithToken extends User {
  api_token: string
}

export interface UserCreate {
  username: string
  email: string
  description?: string
  ssh_key?: string
  superadmin?: boolean
}

export interface UserUpdate {
  email?: string | null
  description?: string | null
  ssh_key?: string | null
  // Ignored by the API unless the caller is a superadmin
  superadmin?: boolean | null
  /** Superadmins only; null follows the global quota again */
  max_zpods?: number | null
}

export const ZpodStatus = {
  ACTIVE: "ACTIVE",
  BUILDING: "BUILDING",
  CONFIG_SCRIPTS: "CONFIG_SCRIPTS",
  DELETED: "DELETED",
  DELETING: "DELETING",
  DEPLOY_FAILED: "DEPLOY_FAILED",
  DESTROY_FAILED: "DESTROY_FAILED",
  PENDING: "PENDING",
} as const

export type ZpodStatus = (typeof ZpodStatus)[keyof typeof ZpodStatus]

export interface Endpoint {
  id: number
  name: string
  description: string
  /** ACTIVE, MAINTENANCE (zpodapi refuses new zPods, destroys, component, disk, global
   *  routing and enet changes on it) or DELETED */
  status: string
}

export interface EndpointCompute {
  driver: string
  hostname: string
  username: string
  datacenter: string
  resource_pool: string
  storage_policy: string
  storage_datastore: string
  contentlibrary: string
  vmfolder: string
  vds: string
}

export interface EndpointNetwork {
  driver: string
  hostname: string
  username: string
  networks: string
  transportzone: string
  edgecluster: string
  t0: string
}

export interface EndpointFull extends Endpoint {
  endpoints: {
    compute: EndpointCompute
    network: EndpointNetwork
  }
}

export interface EndpointComputeCreate {
  driver: string
  hostname: string
  username: string
  password: string
  datacenter: string
  resource_pool: string
  storage_datastore: string
  storage_policy: string
  contentlibrary: string
  vmfolder: string
  vds: string
}

export interface EndpointNetworkCreate {
  driver: string
  hostname: string
  username: string
  password: string
  networks: string
  transportzone: string
  edgecluster: string
  t0: string
}

export interface EndpointCreate {
  name: string
  description: string
  endpoints: {
    compute: EndpointComputeCreate
    network: EndpointNetworkCreate
  }
}

export interface EndpointPasswordUpdate {
  endpoints: {
    compute: { password: string }
    network: { password: string }
  }
}

// --- Inventory types (used by endpoint create/edit dialogs and test server) ---

export interface DatastoreItem {
  moRef: string
  name: string
  capacityGB: number
  usedGB: number
  type: string
}

export interface ResourcePoolItem {
  name: string
  type: "cluster" | "resource_pool"
}

export interface VmFolderTreeItem {
  name: string
  children: VmFolderTreeItem[]
}

export interface VsphereInventory {
  datacenters: string[]
  resourcePools: ResourcePoolItem[]
  datastores: DatastoreItem[]
  vmFolders: VmFolderTreeItem[]
  vds: string[]
}

export interface NsxInventory {
  transportZones: string[]
  edgeClusters: string[]
  t0Gateways: string[]
}

export interface InventoryResult<T> {
  connected: boolean
  version?: string
  error?: string
  inventory?: T
}

export interface ComponentFull {
  /** Its directory under /products, measured hourly */
  file_size_bytes?: number | null
  /** A download in flight: bytes written, expected, when it started, when last read */
  download_bytes?: number | null
  download_expected_bytes?: number | null
  download_started_at?: string | null
  download_updated_at?: string | null
  /** From the library JSON: only "https" downloads; others (customerconnect, …) fail as an unsupported engine */
  download_engine?: string | null
  /** open: https, no credentials; broadcom_token: the Broadcom depot (needs the download token setting); unsupported: not https */
  download_access?: "open" | "broadcom_token" | "unsupported" | null
  /** From the library JSON: the product page (null when the JSON has none) */
  component_url?: string | null
  /** From the library JSON: deployed inside the zPod's ESXi hosts (L2) rather than on the endpoint;
   *  a profile item's `nested` overrides it. Older APIs: absent */
  component_isnested?: boolean | null
  id: number
  component_uid: string
  component_name: string
  component_version: string
  component_description: string
  library_name: string
  filename: string
  jsonfile: string
  status: string
  download_status: string | null
  file_checksum: string
  /** The VM's size from the library (its OVF, or its JSON); null when unknown, e.g. a vcsa (an ISO)
   *  or a component whose OVA is not downloaded yet */
  default_sizing?: ComponentSizing | null
}

export interface ComponentSizing {
  vcpu: number | null
  /** GB */
  vmem: number | null
  vnics: number | null
  /** GB each */
  vdisks: number[] | null
  source: "ovf" | "json"
}

export interface Library {
  id: number
  name: string
  description: string
  git_url: string
  enabled: boolean
  creation_date: string
  last_modified_date: string | null
}

/** Where a nested component is plugged in; every field optional, the zPod's defaults otherwise */
export interface ComponentNetworkSpec {
  portgroup?: string | null
  ip?: string | null
  gateway?: string | null
  dns?: string | null
}

export interface ProfileItem {
  component_uid: string
  host_id: number | null
  hostname: string | null
  vcpu: number | null
  vmem: number | null
  vnics: number | null
  vdisks: number[] | null
  nested?: boolean | null
  network?: ComponentNetworkSpec | null
  vlan_id?: number | null
}

export interface Profile {
  id: number
  name: string
  profile: (ProfileItem | ProfileItem[])[]
  creation_date: string
  last_modified_date: string
}

export interface ProfileItemCreate {
  component_uid: string
  host_id?: number | null
  hostname?: string | null
  vcpu?: number | null
  vmem?: number | null
  vnics?: number | null
  vdisks?: number[] | null
  nested?: boolean | null
  network?: ComponentNetworkSpec | null
  vlan_id?: number | null
}

export interface ProfileCreate {
  name: string
  profile: (ProfileItemCreate | ProfileItemCreate[])[]
}

export interface ProfileUpdate {
  name?: string | null
  profile?: (ProfileItemCreate | ProfileItemCreate[])[] | null
}

export interface Setting {
  id: number
  name: string
  description: string
  value: string
}

export interface SettingCreate {
  name: string
  description: string
  value: string
}

export interface SettingUpdate {
  description?: string | null
  value?: string | null
}

export interface ZpodComponentView {
  component: {
    id: number
    component_uid: string
    component_name: string
    component_version: string
    component_description: string
  }
  ip: string | null
  hostname: string | null
  fqdn: string | null
  password: string | null
  // type: ssh, ui*, or api-talos (Talos has no SSH or login user: username is null)
  usernames: { username: string | null; type: string }[]
  status: string
  /** The sizing the VM got at deploy (vmem in GB, vdisks in GB each); null before it was recorded, and for a vcsa */
  vcpu?: number | null
  vmem?: number | null
  vnics?: number | null
  vdisks?: number[] | null
}

export const ZpodNetworkKind = {
  ZPOD: "zpod",
  USER: "user",
  ZCORE: "zcore",
} as const

export type ZpodNetworkKind = (typeof ZpodNetworkKind)[keyof typeof ZpodNetworkKind]

export const ZpodNetworkRouting = {
  LOCAL: "LOCAL",
  GLOBAL: "GLOBAL",
  PENDING: "PENDING",
} as const

export type ZpodNetworkRouting = (typeof ZpodNetworkRouting)[keyof typeof ZpodNetworkRouting]

export const ZpodNetworkStatus = {
  ACTIVE: "ACTIVE",
  DISABLED: "DISABLED",
  MISSING: "MISSING",
  UNKNOWN: "UNKNOWN",
} as const

export type ZpodNetworkStatus = (typeof ZpodNetworkStatus)[keyof typeof ZpodNetworkStatus]

/** A network as embedded in the zPod view. The fields after `cidr` come with
 *  zpodapi's user networks; an older zpodapi sends `id` and `cidr` only. */
export interface ZpodNetwork {
  id: number | null
  cidr: string
  name?: string
  vlan_id?: number
  gateway?: string
  kind?: ZpodNetworkKind
  masquerade?: boolean
  routing?: ZpodNetworkRouting
}

/** GET /zpods/{id}/networks: every network on the box, with its live status. */
export interface ZpodNetworkView {
  id: number | null // null for the zcore rows, which exist on the box only
  name: string
  cidr: string
  vlan_id: number
  gateway: string // with prefix, e.g. "10.42.111.1/24"
  kind: ZpodNetworkKind
  masquerade: boolean
  routing: ZpodNetworkRouting
  status: ZpodNetworkStatus
}

export interface ZpodNetworkCreate {
  name: string
  vlan: number
  gateway: string
  masquerade: boolean
  routing: Exclude<ZpodNetworkRouting, "PENDING">
}

export interface ZpodNetworkRoutingView {
  network: ZpodNetworkView
  flow_run_id: string | null // null when nothing had to change
}

/** A routing flow run as zpodengine reports it. `state` is Prefect's state type. */
export interface ZpodNetworkRoutingRunView {
  network: ZpodNetworkView
  flow_run_id: string
  name: string | null
  state: string
  message: string | null // for a failed run, the failing check
}

// --- zPod storage: zcore's disks, the storages on them and their NFS exports ---

export type ZpodDiskKind = "zpod" | "user" // zpod: the deploy's sda and sdb, never removed
export type ZpodDiskStatus = "ACTIVE" | "PENDING" | "MISSING" | "UNKNOWN"
// zboxapi's live classification of a disk
export type ZpodDiskState = "system" | "protected" | "blank" | "foreign" | "in-use"

export interface ZpodDiskView {
  id: number | null // null for a disk zcore has that no zPodFactory row describes
  device: string | null // "/dev/sdc"; null when zcore does not see the row's disk
  scsi: string | null // "0:2"
  size_gb: number // GiB
  state: ZpodDiskState | null
  storage: string | null
  kind: ZpodDiskKind
  status: ZpodDiskStatus
  disk_uuid: string | null
}

/** A disk flow run (add, grow, remove). `state` is Prefect's state type. */
export interface ZpodDiskRunView {
  disk: ZpodDiskView | null // null once a remove deleted it
  flow_run_id: string | null
  name: string | null
  state: string
  message: string | null
}

export interface ZpodStorageFolderView {
  name: string
  path: string
  exported: boolean
  protected: boolean
  empty: boolean
  mode: string // "0777"
  owner: string // "root:root"
}

export interface ZpodStorageView {
  name: string // STORAGEnn
  mountpoint: string
  disk: string // "sdc"
  device: string // "/dev/sdc1", or the LV
  layout: "raw" | "lvm"
  vg: string | null
  lv: string | null
  fstype: string | null
  uuid: string | null
  size_bytes: number
  used_bytes: number
  available_bytes: number
  protected: boolean
  managed: boolean
  exports: number
  folders: ZpodStorageFolderView[]
  kind: "zcore" | "user" // zcore: STORAGE01, grow only
}

export interface ZpodStorageStep {
  step: string
  target: string
  detail: string
  status: "planned" | "done" | "nochange" | "failed" | "skipped"
  exit_code: number | null
  command: string | null
  output: string | null
}

/** zboxapi's answer to a storage create, grow or delete: the step table. */
export interface ZpodStorageOperation {
  operation: string
  name: string
  dry_run: boolean
  storage: ZpodStorageView | null
  steps: ZpodStorageStep[]
  rollback: ZpodStorageStep[]
  changed: boolean | null
  disk_state: string | null // after a delete: what the disk is now
}

export interface ZpodNfsExportView {
  path: string
  storage: string | null // null for an export outside /FILER/<storage>/<folder>
  folder: string | null
  options: string
  clients: { client: string; options: string }[]
  owner: string // "system" (/etc/exports) | "user-defined"
  protected: boolean
  active: boolean
  folder_exists: boolean
}

export interface ZpodNfsStatus {
  service: string // "active"
  enabled: boolean
  versions: string[]
  threads: number | null
  exports: number
  exports_in_files: number
  inactive_exports: string[]
  clients: { client: string; path: string | null; version: string }[] // path: NFSv3 only
}

export interface ZpodNfsCreate {
  storage: string
  folder: string
  clients?: string[] | null // none: * (any host)
  options?: string | null
}

export const ZpodPermission = {
  OWNER: "OWNER",
  ADMIN: "ADMIN",
  USER: "USER",
} as const

export type ZpodPermission = (typeof ZpodPermission)[keyof typeof ZpodPermission]

export interface PermissionGroup {
  id: number
  name: string
  users: User[]
}

export interface PermissionGroupCreate {
  name: string
}

export const EndpointPermission = {
  USER: "USER",
} as const

export type EndpointPermission = (typeof EndpointPermission)[keyof typeof EndpointPermission]

export interface EndpointPermissionView {
  id: number
  permission: EndpointPermission
  users: User[]
  permission_groups: PermissionGroup[]
}

export interface ZpodPermissionView {
  id: number
  permission: ZpodPermission
  users: User[]
  permission_groups: PermissionGroup[]
}

export interface ZpodPermissionMineView {
  permission: ZpodPermission
}

export interface ZpodPermissionUserAddRemove {
  user_id?: number | null
  username?: string | null
}

export interface ZpodPermissionGroupAddRemove {
  group_id?: number | null
  groupname?: string | null
}

export interface ZpodCreate {
  name: string
  endpoint_id: number
  profile: string
  domain?: string
}

export interface Zpod {
  id: number
  name: string
  description: string | null
  password: string | null
  domain: string
  profile: string
  status: ZpodStatus
  creation_date: string
  last_modified_date: string | null
  features: Record<string, unknown> | null
  endpoint: Endpoint | null
  networks: ZpodNetwork[]
  components: ZpodComponentView[]
  permissions: ZpodPermissionView[]
}

export interface ZpodDnsEntry {
  ip: string
  hostname: string
}

export interface ZpodDnsCreate {
  hostname: string
  ip?: string | null
  host_id?: number | null
}

// --- Instance statistics (GET /stats/overview) ---

/** 5-minute samples over 24h, hourly up to 90d, daily beyond */
export type UsageResolution = "5m" | "1h" | "1d"

export type StatsRange = "24h" | "7d" | "30d" | "90d" | "12m" | "all"
export type StatsBucketSize = "hour" | "day" | "week" | "month"

/** One bucket of the range (a day for 7d and 30d, a week for 90d, a month for 12m and all), in the requested time zone */
export interface StatsSeriesBucket {
  /** Bucket start, ISO 8601 with its offset */
  start: string
  created: number
  deleted: number
  /** Most zPods alive at once within the bucket */
  active_peak: number
  /** FAILED and CRASHED deploy runs; a run a destroy cancelled is not counted */
  deploy_failed: number
}

export interface StatsProfileCount {
  profile: string
  created: number
}

export interface StatsOverview {
  range: StatsRange
  start: string
  end: string
  /** zPod and user name prefixes left out of the figures, e.g. ["e2e-"]; include_excluded=true counts them */
  excluded_prefixes?: string[]
  bucket: StatsBucketSize
  tz: string
  /** True when the caller may see breakdowns by owner and endpoint (superadmins) */
  breakdowns: boolean
  /** zPods not DELETED */
  active_now: number
  active_peak: number
  created: number
  deleted: number
  /** Finished deploy runs; null when Prefect is unreachable */
  deploy_runs: number | null
  /** null when Prefect is unreachable */
  deploy_failed: number | null
  /** Up to 3 */
  top_profiles: StatsProfileCount[]
  /** Over the zPods deleted in the range; null when none were */
  lifetime_median_seconds: number | null
  lifetime_p90_seconds: number | null
  buckets: StatsSeriesBucket[]
}

// --- Metrics page (GET /stats/zpods, /stats/users, /stats/library, /stats/engine*) ---

/** Common to every /stats answer */
export interface StatsWindow {
  range: StatsRange
  start: string
  end: string
  tz: string
  /** zPod and user name prefixes left out of the figures, e.g. ["e2e-"]; include_excluded=true counts them */
  excluded_prefixes?: string[]
}

export interface StatsKeyCount {
  key: string
  created: number
  active: number
}

export interface StatsZpods extends StatsWindow {
  bucket: StatsBucketSize
  breakdowns: boolean
  totals: { active_now: number; active_peak: number; created: number; deleted: number }
  /** zPods per status right now */
  status_now: Record<string, number>
  buckets: StatsSeriesBucket[]
  by_profile: StatsKeyCount[]
  lifetimes: {
    median_seconds: number | null
    p90_seconds: number | null
    histogram: { label: string; count: number }[]
  }
  /** Superadmins only */
  by_endpoint: StatsKeyCount[] | null
  /** Superadmins only */
  by_owner: StatsKeyCount[] | null
}

export interface StatsUsers extends StatsWindow {
  bucket: StatsBucketSize
  total: number
  enabled: number
  disabled: number
  superadmins: number
  active_7d: number
  active_30d: number
  groups: number
  buckets: { start: string; new: number }[]
}

export interface StatsLibrary extends StatsWindow {
  components: number
  active: number
  download_status: Record<string, number>
  download_failures: Record<string, number>
  by_library: { key: string; components: number }[]
  most_used: { key: string; added: number }[]
  add_failed: number
  /** The filesystem holding the downloaded components; null until first measured */
  storage?: LibraryStorage | null
  /** Largest first */
  by_type?: { component_name: string; components: number; size_gb: number }[]
  /** The ten largest components */
  largest?: { component_uid: string; size_gb: number }[]
  downloads?: { available: number; downloaded: number; in_progress: number; failed: { component_uid: string; download_status: string }[] }
  /** One per downloaded component, most deployed in the range first, then largest */
  usage?: LibraryComponentUsage[]
  /** Size of the downloaded components neither deployed in the range nor in any zPod */
  reclaimable_gb?: number
}

export interface LibraryComponentUsage {
  component_uid: string
  component_name: string
  /** null until the hourly measure */
  size_gb: number | null
  /** Added to zPods within the range, excluded prefixes left out */
  deployed: number
  /** zPods not deleted holding it now, any name */
  in_use: number
  /** The last time it was added to any zPod; null for never */
  last_used: string | null
  /** The profiles that reference it, sorted */
  profiles?: string[]
  /** Added to zPods in the last 30 days, whatever the range */
  deploys_30d?: number
  /** Of which added to a running zPod (not at its deploy) */
  day2_adds_30d?: number
  /** Delete first: 1 no profile and rarely deployed, 2 no profile, 3 in a profile; null while a zPod holds it */
  reclaim_group?: 1 | 2 | 3 | null
}

export interface LibraryStorage {
  sampled_at: string
  total_gb: number
  used_gb: number
  free_gb: number
  free_pct: number
  components_gb: number
  /** Used space on that filesystem that is not components */
  other_gb: number
}

export interface LibraryStorageHistory {
  range: StatsRange
  start: string
  end: string
  resolution: UsageResolution
  samples: { ts: string; total_gb: number; used_gb: number; free_gb: number; components_gb: number }[]
}

export interface StatsEngineFlow {
  flow: string
  completed: number
  failed: number
  crashed: number
  cancelled: number
  p50_seconds: number | null
  p90_seconds: number | null
}

export interface StatsEngineBucket {
  start: string
  completed: number
  failed: number
  crashed: number
  cancelled: number
}

export interface StatsEngine extends StatsWindow {
  bucket: StatsBucketSize
  breakdowns: boolean
  prefect_reachable: boolean
  /** completed / (completed + failed + crashed), in percent; null without runs. CANCELLED is left out */
  success_rate: number | null
  /** Most runs first */
  flows: StatsEngineFlow[]
  buckets: StatsEngineBucket[]
  daily_days: number
  /** Superadmins only: the latest 10 not dismissed, then dismissed ones (Prefect tag) */
  /** Superadmins, newer APIs: the failed runs in range not dismissed, beyond the ones listed */
  open_failures?: number | null
  top_failures: { id?: string; dismissed?: boolean; zpod_id?: number | null; profile?: string | null; flow: string; name: string; at: string; message: string; count?: number; first_at?: string | null }[] | null
}

/** Superadmins only; cached 5 s */
export interface StatsEngineLive {
  prefect_reachable: boolean
  runs: { name: string; flow: string; state: string; started: string | null; elapsed_seconds: number | null }[]
  workers: { pool: string; name: string; status: string | null; last_heartbeat: string | null }[]
}

export interface StatsComponentTiming {
  component_uid: string
  deploys: number
  deploy_p10_seconds?: number | null
  deploy_p50_seconds: number | null
  deploy_p90_seconds: number | null
  postscripts_p10_seconds?: number | null
  postscripts_p50_seconds: number | null
  postscripts_p90_seconds: number | null
  /** Newer APIs only: absent before zpodcore counted the config_scripts step */
  config_scripts_p10_seconds?: number | null
  config_scripts_p50_seconds?: number | null
  config_scripts_p90_seconds?: number | null
}

export interface StatsEngineComponents extends StatsWindow {
  /** Slowest first */
  components: StatsComponentTiming[]
}

// --- vSphere usage (GET /stats/endpoints/*, /stats/zpods/usage, /zpods/{id}/usage*) ---

/** One endpoint sample: its cluster's capacity and use, and the zPod datastore */
/** A figure is null when its section was not read that run (hosts, datastore, VM or vApp list) */
export interface EndpointUsageSample {
  ts: string
  hosts: number
  cores: number
  threads: number
  cpu_capacity_mhz: number
  cpu_used_mhz: number | null
  cpu_demand_mhz: number
  cpu_demand_max_mhz: number
  mem_capacity_mb: number
  mem_consumed_mb: number | null
  mem_consumed_max_mb: number | null
  mem_demand_mb: number
  /** All powered-on VMs on the cluster */
  vcpu_alloc: number | null
  vram_alloc_mb: number | null
  /** Powered-on VMs in zPod vApps only */
  vcpu_alloc_zpods: number | null
  vram_alloc_zpods_mb: number | null
  ds_capacity_gb: number | null
  ds_used_gb: number | null
  /** Includes thin uncommitted space */
  ds_provisioned_gb: number | null
  vms: number | null
  zpod_vms: number | null
  zpods: number | null
  /** Contention and reclaim counters; null when they could not be read (and on older samples) */
  /** Memory transparent page sharing saves: shared guest memory minus what backs it, zero pages included */
  mem_tps_saved_mb?: number | null
  mem_balloon_mb?: number | null
  mem_swapped_mb?: number | null
  mem_compressed_mb?: number | null
  /** % of time VMs were ready but not scheduled: average over the hosts, and the worst host (rollups keep the max) */
  cpu_ready_pct?: number | null
  cpu_ready_max_pct?: number | null
  /** Overall CPU contention: ready, co-stop and the rest */
  cpu_latency_pct?: number | null
  /** % of time waiting on swapped or compressed memory */
  mem_latency_pct?: number | null
  /** The worst device latency over the period */
  disk_latency_max_ms?: number | null
  drs_enabled?: boolean | null
  /** manual | partiallyAutomated | fullyAutomated */
  drs_behavior?: string | null
}

/** GET /stats/endpoints/{id}/hosts, superadmins only: each host at the latest collect */
export interface EndpointHost {
  host_moref: string
  name: string
  connection: string
  maintenance: boolean
  cpu_capacity_mhz: number
  cpu_used_mhz: number
  /** Its powered-on VMs' demand (older APIs: absent) */
  cpu_demand_mhz?: number | null
  cpu_demand_pct?: number | null
  cpu_pct: number
  mem_capacity_mb: number
  mem_consumed_mb: number
  mem_pct: number
  /** null (with cpu_demand and the allocations) when the VM list was not read */
  vms_on: number | null
  vcpu_alloc: number | null
  vram_alloc_mb: number | null
  mem_tps_saved_mb: number | null
  mem_balloon_mb: number | null
  mem_swapped_mb: number | null
  mem_compressed_mb: number | null
  cpu_ready_pct: number | null
  cpu_latency_pct: number | null
  mem_latency_pct: number | null
  disk_latency_max_ms: number | null
}

export interface EndpointHosts {
  endpoint_id: number
  updated_at: string | null
  drs_enabled: boolean | null
  drs_behavior: string | null
  /** Over the hosts in service only (connected, not in maintenance); percentage points */
  balance: { cpu_pct_spread: number | null; mem_pct_spread: number | null; busiest_host: string | null; vms_spread: number | null } | null
  hosts: EndpointHost[]
}

/** Superadmins only */
export interface EndpointUsageLive {
  endpoint_id: number
  /** ff_usage_collect */
  collecting: boolean
  /** null before the first collect */
  sample: EndpointUsageSample | null
  age_seconds: number | null
  vcpu_per_core: number | null
  vcpu_per_thread: number | null
  vram_ratio: number | null
  storage_ratio: number | null
}

/** Superadmins only. Hourly up to 90d, daily beyond; a missing bucket is a gap */
export interface EndpointUsageHistory {
  endpoint_id: number
  range: StatsRange
  start: string
  end: string
  resolution: UsageResolution
  samples: EndpointUsageSample[]
}

/** Superadmins only: the fleet */
export interface ZpodsUsage {
  excluded_prefixes?: string[]
  collecting: boolean
  sampled_at: string | null
  heaviest: {
    zpod_id: number
    zpod_name: string
    profile: string
    endpoint_id: number
    vcpu: number
    vmem_mb: number
    cpu_used_mhz: number
    mem_host_mb: number
    disk_provisioned_gb: number
  }[]
  /** Averages per zPod */
  profiles: {
    profile: string
    zpods: number
    vcpu_recorded: number | null
    vmem_recorded_gb: number | null
    cpu_used_mhz: number | null
    mem_host_mb: number | null
  }[]
}

/** One of the zPod's L1 VMs (zcore, the ESXi hosts…); nested VMs are not visible */
export interface ZpodUsageVm {
  vm_moref: string
  name: string
  power_state: "on" | "off"
  vcpu: number
  vmem_mb: number
  vnics: number
  vdisks: number
  provisioned_gb: number
  committed_gb: number
  cpu_used_mhz: number
  /** Newer APIs: CPU the VM asked for (above used when it waits for a CPU), and its ceiling
   *  (vCPU at its host's core speed); absent before, null when vSphere gives none */
  cpu_demand_mhz?: number | null
  cpu_max_mhz?: number | null
  mem_host_mb: number
  mem_guest_mb: number
  /** Taken back from the guest by the host (older APIs: absent) */
  mem_balloon_mb?: number
  mem_swapped_mb?: number
  mem_compressed_mb?: number
  updated_at: string
}

export interface ZpodUsage {
  zpod_id: number
  collecting: boolean
  updated_at: string | null
  vms: ZpodUsageVm[]
  /** Powered-on VMs only */
  vcpu: number
  /** Powered-on VMs only */
  vmem_mb: number
  provisioned_gb: number
  committed_gb: number
  cpu_used_mhz: number
  mem_host_mb: number
  mem_guest_mb?: number
  /** Balloon + swapped + compressed */
  mem_reclaimed_mb?: number
}

export interface ZpodUsageHistory {
  zpod_id: number
  range: StatsRange
  start: string
  end: string
  resolution: UsageResolution
  samples: {
    ts: string
    vms_on: number
    vcpu: number
    vmem_mb: number
    vnics: number
    disk_provisioned_gb: number
    disk_committed_gb: number
    cpu_used_mhz: number
    cpu_demand_mhz: number
    cpu_demand_max_mhz: number
    mem_host_mb: number
    mem_guest_mb: number
    mem_balloon_mb?: number
    mem_swapped_mb?: number
    mem_compressed_mb?: number
  }[]
}

// --- zPod activity log (GET /zpods/{id}/events) ---

export type ZpodEventKind = "action" | "operation" | "step"
export type ZpodEventStatus = "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED"

export interface ZpodEvent {
  id: number
  zpod_id: number
  /** A step's operation */
  parent_id: number | null
  kind: ZpodEventKind
  /** e.g. zpod.deploy, network.add; a step's is its step name (prep, deploy, postscripts…) */
  action: string
  /** Operations and steps; null for actions */
  status: ZpodEventStatus | null
  /** 3 err, 4 warning, 5 notice, 6 info */
  severity: number
  /** Naive UTC */
  started_at: string
  /** Naive UTC; null while RUNNING */
  ended_at: string | null
  source: "api" | "engine" | "system"
  /** null for system and engine rows */
  actor_name: string | null
  target_kind: string | null
  /** A step's is the Prefect task name: "<zpod> <component> (<host>): <step>" */
  target_name: string | null
  /** The human line, written once */
  message: string
  /** Secrets masked as "********" */
  details: Record<string, unknown> | null
  flow_run_id: string | null
}

export interface ZpodEventWithChildren extends ZpodEvent {
  children: ZpodEvent[]
}

export interface ZpodEventsQuery {
  after_id?: number
  /** Older pages: the newest `limit` rows with a lower id, oldest first */
  before_id?: number
  kind?: ZpodEventKind
  /** Prefix filter, e.g. "network" or "disk.add" */
  action?: string
  limit?: number
}

// --- Host (GET /stats/host): the server running the stack, computed live ---

export interface HostFilesystem {
  /** "products" is the library's download space; "system" is Docker's data root, only when it is a separate filesystem */
  name: string
  total_gb: number
  used_gb: number
  free_gb: number
  free_pct: number
}

export interface HostStats {
  cpus: number
  /** 1, 5 and 15 minute load averages */
  load: [number, number, number]
  cpu_pct: number
  memory: { total_gb: number; used_gb: number; available_gb: number; used_pct: number }
  filesystems: HostFilesystem[]
  /** The host's uptime (a container's /proc/uptime is the host's) */
  uptime_seconds?: number | null
  /** Updates and reboot, from the appliance's host-status timer; null when it isn't installed */
  host_status?: HostUpdateStatus | null
}

export interface HostUpdateStatus {
  generated_at: string
  age_seconds: number
  /** Not rewritten for 2 hours: the timer stopped */
  stale: boolean
  hostname: string | null
  uptime_seconds: number | null
  kernel_running: string | null
  kernel_installed: string | null
  reboot_required: boolean
  reboot_packages: string[]
  reboot_required_since?: string | null
  /** As of apt's last list update */
  upgradable: string[]
  security: string[]
  /** Of which from Debian's archives; the rest is third-party (docker, ...) */
  debian?: string[]
  /** Per upgradable package (newer host-status timers) */
  versions?: Record<string, { suite: string | null; candidate: string | null; installed: string | null }>
  apt_lists_at: string | null
  unattended_upgrades: boolean | null
  unattended_last_run: string | null
  installed_at: string | null
  stack_version: string | null
}

export interface HostHistorySample {
  ts: string
  cpus: number
  load1: number
  load5: number
  load15: number
  cpu_pct: number
  /** The period's peak; equals cpu_pct at 5-minute resolution */
  cpu_max_pct: number
  mem_total_gb: number
  mem_used_gb: number
  mem_used_max_gb: number
  products_total_gb: number
  products_free_gb: number
}

export interface HostHistory {
  range: StatsRange
  start: string
  end: string
  resolution: UsageResolution
  samples: HostHistorySample[]
}

/** GET /stats/endpoints/{id}/hosts/history, superadmins only: one series per host name within the range */
export type EndpointHostSample = Omit<EndpointHost, "host_moref" | "name"> & { ts: string }

export interface EndpointHostSeries {
  name: string
  /** More than one when the host was replaced under the same name */
  host_morefs: string[]
  /** false once the host has left the cluster */
  present: boolean
  last_seen: string | null
  samples: EndpointHostSample[]
}

export interface EndpointHostsHistory {
  endpoint_id: number
  range: StatsRange
  start: string
  end: string
  resolution: UsageResolution
  /** Present hosts first, then by name */
  hosts: EndpointHostSeries[]
}

/** GET /zpods/footprint: what a zPod's VMs hold now (last usage collect) */
export interface ZpodFootprint {
  zpod_id: number
  vms: number
  vms_on: number
  /** Powered-on VMs */
  vcpu: number
  vmem_mb: number
  /** Consumed on the host */
  mem_host_mb: number
  /** Active in the guests; ballooned + swapped + compressed (older APIs: absent) */
  mem_guest_mb?: number
  mem_reclaimed_mb?: number
  updated_at: string | null
}

/** GET /stats/endpoints/summary (superadmins): an endpoint's line on the Endpoints list */
export interface EndpointSummary {
  endpoint_id: number
  sampled_at: string | null
  fresh: boolean
  cpu_demand_pct: number | null
  mem_consumed_pct: number | null
  ds_used_pct: number | null
  ds_capacity_gb: number | null
  mem_capacity_mb?: number | null
  mem_consumed_mb?: number | null
  zpods: number | null
  hosts: number
  hosts_connected: number
  hosts_maintenance: number
  /** Worst host, last hour */
  cpu_latency_max_pct: number | null
  cpu_latency_worst_host: string | null
  health: {
    vcenter_ok: boolean | null
    vcenter_version: string | null
    vcenter_error: string | null
    /** Reachable, but some sections were not read: "<section>: <error>" joined with "; " */
    vcenter_partial?: string | null
    vcenter_checked_at: string | null
    nsx_ok: boolean | null
    nsx_version: string | null
    nsx_error: string | null
    nsx_checked_at: string | null
  } | null
}

/** GET /stats/profiles: a profile's use */
export interface ProfileUse {
  profile: string
  active_zpods: number
  deploys_30d: number
  last_deployed: string | null
  runs_30d: number
  failed_30d: number
  success_rate: number | null
  deploy_p50_seconds: number | null
  measured_zpods: number
  vcpu: number | null
  vmem_mb: number | null
  mem_host_mb: number | null
  prefect_reachable: boolean
}

/** GET /stats/libraries: a library's state */
export interface LibraryState {
  library_id: number
  name: string
  available: number
  enabled: number
  downloaded: number
  on_disk_gb: number
  deploys_30d: number
  failed_downloads: number
  last_resync: string | null
  commit_sha: string | null
  commit_message: string | null
  commit_at: string | null
  /** Commits on the remote not pulled yet; null: unknown */
  behind: number | null
  /** The remote branch's newest commit; null when up to date or the fetch failed */
  remote_sha?: string | null
  remote_message?: string | null
  remote_at?: string | null
  /** Newest first: up to 5 not pulled, the current commit, then the 3 before it (first-parent) */
  commits?: { sha: string; message: string; at: string; author: string | null; pulled: boolean }[]
}

/** GET /settings/registry: a setting zPodFactory knows */
export interface KnownSetting {
  name: string
  type: "bool" | "days" | "int" | "percent" | "text" | "ssh_key" | "cidr" | "csv" | "level" | "secret"
  default: string | null
  used_by: string
}

/** GET /settings/retention: what a retention setting keeps */
export interface SettingRetention {
  name: string
  tables: string
  rows: number
  oldest: string | null
  size_bytes: number
  days: number | null
  drops: number | null
}

/** GET /stats/users/activity (superadmins) */
export interface UserActivity {
  user_id: number
  zpods: number
  zpod_ids: number[]
  /** Effective: own max_zpods, else ff_max_zpods_per_user; 0 no limit */
  quota: number
  quota_own: boolean
  vcpu: number
  mem_host_mb: number
  deploys_30d: number
  failed_30d: number
  groups: string[]
  recent: { action: string; target: string | null; at: string; zpod_id: number | null }[]
}

export type { AccessGraph } from "@/lib/access"

/** GET /stats/attention (superadmins) */
export interface AttentionItem {
  /** from the API; zpod_failed and components_down are added by the Dashboard from the zPods list */
  kind: "deploy_failed" | "zpod_old" | "download_failed" | "profile_not_ready" | "endpoint_down" | "reboot_pending" | "zpod_failed" | "components_down"
  severity: "critical" | "warning" | "info"
  title: string
  detail: string
  link: string
  at: string | null
  dismiss_key: string | null
}

/** GET /stats/about */
export interface AboutInfo {
  zpodapi: string
  prefect: string | null
  /** The Prefect UI the factory's engine publishes (ZPODENGINE_HOSTPORT); null when unknown (older APIs: absent) */
  prefect_ui_url?: string | null
  postgres: string | null
  latest: { version: string; published_at: string | null; url: string | null } | null
  update_available: boolean
  zpodweb_latest: { version: string; published_at: string | null; url: string | null } | null
  changelog: string | null
  uptime_seconds: number | null
  host_status: HostUpdateStatus | null
}
