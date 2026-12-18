import type {
  DiskGauge,
  ServerStatusCpu,
  ServerStatusDatabase,
  ServerStatusLoop,
  ServerStatusMemory,
  ServerStatusTemp,
} from '../../domain/site/serverStatus'

/**
 * What the box says about itself, read from the operating system and the Node runtime
 * (spec 44, section 3.2): the room on the disks, the memory, the load, the delay of the event loop,
 * the size of the database files, the temporary folder.
 *
 * A port because `src/application` may not touch `node:fs` or `node:os`, and because a test must be
 * able to describe a box that is nearly full without filling one. **Nothing here carries a path, a host
 * name or an address**: the adapter is given the folders to look at and returns sizes.
 *
 * Every figure is a whole, non-negative number. A reading that could not be taken is `null` for the
 * parts that may be missing (a disk, the database files, the temporary folder); it is never a thrown
 * error, so one failing `statfs` does not blank the whole page.
 */
export interface ServerReading {
  readonly nodeVersion: string
  readonly appUptimeSeconds: number
  readonly machineUptimeSeconds: number
  readonly cores: number
  readonly media: DiskGauge | null
  readonly database: (DiskGauge & { readonly sameDiskAsMedia: boolean }) | null
  readonly memory: ServerStatusMemory
  readonly cpu: ServerStatusCpu
  readonly loop: ServerStatusLoop
  readonly databaseFiles: ServerStatusDatabase | null
  readonly temp: ServerStatusTemp | null
}

export interface ServerProbe {
  read(): Promise<ServerReading>
}
