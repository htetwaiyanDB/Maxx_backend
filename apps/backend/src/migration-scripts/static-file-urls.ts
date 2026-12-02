/**
 * Repoints file links that were stored while the file provider still resolved a
 * loopback origin.
 *
 * The provider bakes `backend_url` into every URL it saves, and each product
 * export stores one in the admin notification the dashboard renders as the
 * download button. Builds released before `BACKEND_URL` was set wrote
 * `http://localhost:<port>/static/<file>`, so clicking that button pointed the
 * browser at the visitor's own machine and the CSV never arrived. Declaring the
 * file module fixes new exports; this repairs the rows already in the database,
 * so the downloads that are already in the feed work without exporting again.
 *
 * Runs once, on the next `medusa db:migrate` that ships this file (Medusa records
 * completed migration scripts in the database), and is a no-op on an install
 * where nothing points at loopback.
 */
import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { INotificationModuleService } from "@medusajs/framework/types"
import { isLoopbackUrl, resolveStaticFilesUrl, rewriteLoopbackUrl } from "../lib/public-file-url"

/** Notifications read per round trip; the feed holds one row per export. */
const PAGE_SIZE = 200

/**
 * Medusa generates `update<Model>` for every model of a module, but the
 * notification module only publishes the create/read half in its interface.
 */
type NotificationStore = INotificationModuleService & {
  updateNotifications(
    data: { id: string; data?: Record<string, unknown> | null }[]
  ): Promise<unknown>
}

type NotificationFileData = {
  file?: { filename?: string; url?: string; mimeType?: string }
  [key: string]: unknown
}

export default async function staticFileUrls({ container }: { container: MedusaContainer }) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const notifications = container.resolve<NotificationStore>(Modules.NOTIFICATION)
  // `medusa db:migrate` runs with NODE_ENV unset (deploy/deploy.sh), so the
  // resolution is asked for the production answer explicitly: it must match what
  // the running service resolved, where a loopback BACKEND_URL is ignored in
  // favour of the public origin in ADMIN_CORS. Local development is still safe -
  // every CORS origin there is loopback too, so nothing resolves and nothing is
  // rewritten.
  const staticFilesUrl = resolveStaticFilesUrl({ ...process.env, NODE_ENV: "production" })

  if (isLoopbackUrl(staticFilesUrl)) {
    // Development, or a deployment whose public origin could not be resolved:
    // there is no address to point the stored links at, so leave them alone.
    return
  }

  let repaired = 0

  for (let skip = 0; ; skip += PAGE_SIZE) {
    const [batch, count] = await notifications.listAndCountNotifications(
      { channel: "feed" },
      { take: PAGE_SIZE, skip }
    )

    for (const notification of batch) {
      const data = (notification.data ?? {}) as NotificationFileData
      const storedUrl = data.file?.url
      const publicUrl = rewriteLoopbackUrl(storedUrl, staticFilesUrl)

      if (!publicUrl || publicUrl === storedUrl) {
        continue
      }

      await notifications.updateNotifications([
        { id: notification.id, data: { ...data, file: { ...data.file, url: publicUrl } } },
      ])
      repaired += 1
    }

    if (!batch.length || skip + batch.length >= count) {
      break
    }
  }

  if (repaired) {
    logger.info(`Repointed ${repaired} stored file link(s) at ${staticFilesUrl}`)
  }
}
