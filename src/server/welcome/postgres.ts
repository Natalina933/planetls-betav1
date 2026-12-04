import "server-only";

import type { WelcomeBook, WelcomeDraft, WelcomePrivateDraft } from "./model.ts";
import type { WelcomeRepository, WelcomeTransaction } from "./service.ts";
import { WelcomeError } from "./service.ts";

export interface WelcomePgConnection {
  query<Row>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  release(discard: boolean): void;
}

type Authority = Awaited<ReturnType<WelcomeTransaction["readAuthority"]>>;
const bookColumns = `b.id, b.housing_id::float8 as "housingId", b.owner_profile_id as "ownerProfileId",
  b.tenant_profile_id as "tenantProfileId", b.collaboration_id as "collaborationId", b.status,
  b.draft_version as "draftVersion", b.published_version as "publishedVersion",
  to_jsonb(b.created_at) as "createdAt", to_jsonb(b.updated_at) as "updatedAt"`;

function transactionQueries(connection: WelcomePgConnection): WelcomeTransaction {
  async function one<Row>(sql: string, values: readonly unknown[]): Promise<Row | null> {
    const { rows } = await connection.query<Row>(sql, values);
    if (rows.length > 1) throw new WelcomeError("conflict");
    return rows[0] ?? null;
  }
  return {
    readAuthority: (actor, housing) => one<Authority>(`
      select jsonb_build_object('id',p.id,'role',p.role,'status',p.status) principal,
        jsonb_build_object('id',h.id,'proprietaire',h.proprietaire) housing,
        a.owner_profile_id as "confirmedOwnerProfileId",
        case when a.collaboration_id is not null then jsonb_build_object(
          'id',c.id,'housingId',c.housing_id,'ownerProfileId',c.owner_profile_id,
          'conciergeProfileId',c.concierge_profile_id,'status',c.status,'startsOn',c.starts_on,
          'ends_on',c.ends_on,'scope',c.scope) end collaboration
      from public.welcome_housing_authority a
      join public.profiles p on p.id = a.tenant_profile_id and p.status = 'active'
      join public.housing h on h.id = a.housing_id
      left join public.housing_collaborations c on c.id = a.collaboration_id
        and c.housing_id = h.id and c.owner_profile_id = a.owner_profile_id and c.concierge_profile_id = p.id
      where a.tenant_profile_id = $1 and a.housing_id = $2 and a.revoked_at is null
        and (a.collaboration_id is null or (c.id is not null and exists (
          select 1 from public.services_contracts sc
          join public.services_contract_versions v on v.contract_id = sc.id
          join public.contract_version_signatures so on so.contract_version_id = v.id
            and so.signer_role = 'owner' and so.signer_profile_id = a.owner_profile_id
          join public.contract_version_signatures sn on sn.contract_version_id = v.id
            and sn.signer_role = 'concierge' and sn.signer_profile_id = p.id
          where sc.collaboration_id = c.id and v.id = a.contract_version_id and v.status = 'signed'
            and v.proposed_owner_id = a.owner_profile_id and v.proposed_concierge_id = p.id
        )))`, [actor, housing]),
    readBookForTenant: (id, actor) => one<WelcomeBook>(
      `select ${bookColumns} from public.welcome_books b where b.id = $1 and b.tenant_profile_id = $2`, [id, actor]),
    listBooksForTenant: async actor => (await connection.query<WelcomeBook>(
      `select ${bookColumns} from public.welcome_books b where b.tenant_profile_id = $1
       order by b.updated_at desc, b.id`, [actor])).rows,
    async countNonArchivedBooks(actor) {
      const row = await one<{ total: number }>(
        "select count(*)::int as total from public.welcome_books where tenant_profile_id = $1 and status <> 'archived'", [actor]);
      if (!row) throw new WelcomeError("conflict");
      return row.total;
    },
    async insertBook(book) {
      await connection.query(`insert into public.welcome_books
        (id,housing_id,owner_profile_id,tenant_profile_id,collaboration_id,status,draft_version,published_version,created_at,updated_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [book.id, book.housingId, book.ownerProfileId, book.tenantProfileId, book.collaborationId,
        book.status, book.draftVersion, book.publishedVersion, book.createdAt, book.updatedAt]);
    },
    async updateBook(book) {
      const updated = await one(`update public.welcome_books set status=$3,draft_version=$4,published_version=$5,updated_at=$6
        where id=$1 and tenant_profile_id=$2 returning id`,
      [book.id, book.tenantProfileId, book.status, book.draftVersion, book.publishedVersion, book.updatedAt]);
      if (!updated) throw new WelcomeError("conflict");
    },
    async insertRevision(id, version, revision, created) {
      await connection.query("insert into public.welcome_revisions values ($1,$2,$3::jsonb,$4)",
        [id, version, JSON.stringify(revision.content), created]);
      await connection.query("insert into public.welcome_private_revisions values ($1,$2,$3::jsonb)",
        [id, version, JSON.stringify(revision.privateContent)]);
    },
    readRevision: (id, version) => one<{ content: WelcomeDraft; privateContent: WelcomePrivateDraft }>(
      `select r.content, p.content as "privateContent" from public.welcome_revisions r
       join public.welcome_private_revisions p using(book_id,version) where r.book_id=$1 and r.version=$2`, [id, version]),
    async readPublicRevision(id, version) {
      return (await one<{ content: WelcomeDraft }>(
        "select content from public.welcome_revisions where book_id=$1 and version=$2", [id, version]))?.content ?? null;
    },
    async revokeLinks(id, time) {
      await connection.query("update public.welcome_share_links set revoked_at=$2 where book_id=$1 and revoked_at is null", [id, time]);
    },
    async insertLink(id, digest, time) {
      await connection.query("insert into public.welcome_share_links (book_id,token_digest,created_at) values ($1,$2,$3)", [id, digest, time]);
    },
    async readPublishedByDigest(digest) {
      const row = await one<WelcomeBook & { content: WelcomeDraft }>(`
        select ${bookColumns}, r.content from public.welcome_share_links l
        join public.welcome_books b on b.id=l.book_id and b.status='published'
        join public.welcome_revisions r on r.book_id=b.id and r.version=b.published_version
        where l.token_digest=$1 and l.revoked_at is null`, [digest]);
      if (!row) return null;
      const { content, ...book } = row;
      return { book, content };
    },
  };
}

export function createWelcomePostgresRepository(connect: () => Promise<WelcomePgConnection>): WelcomeRepository {
  return {
    async transaction(work) {
      const connection = await connect();
      let discard = false;
      try {
        await connection.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
        const result = await work(transactionQueries(connection));
        await connection.query("COMMIT");
        return result;
      } catch (error) {
        try { await connection.query("ROLLBACK"); } catch { discard = true; }
        const code = error && typeof error === "object" && "code" in error ? error.code : null;
        if (code === "40001" || code === "40P01" || code === "23505") throw new WelcomeError("conflict");
        throw error;
      } finally {
        connection.release(discard);
      }
    },
  };
}
