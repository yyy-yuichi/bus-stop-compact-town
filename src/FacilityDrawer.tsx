import { useEffect, useRef } from 'react';
import type { ShoppingFeature } from './types';
import { categoryOf } from './shoppingData';
import MapIcon from './MapIcon';
import SharePlace from './SharePlace';
import FacilityIcon from './FacilityIcon';
import RegisteredDetails from './RegisteredDetails';
import VerifiedFacilityDetails from './VerifiedFacilityDetails';
import FacilityFreshnessDetails from './FacilityFreshnessDetails';
import FacilityRegistryDetails from './FacilityRegistryDetails';
import FacilityAuditDetails from './FacilityAuditDetails';
import FacilityMapLocationNotice from './FacilityMapLocationNotice';
import FacilityGuidanceDetails from './FacilityGuidanceDetails';
import { hasMapLocationIssue } from './facilityMapLocation';
import { dispensingContactReview } from './facilityContact';
import EntranceRouteNotice from './EntranceRouteNotice';
import type { EntranceRoute } from './entranceRouteStudy';

export default function FacilityDrawer({ facility, onClose, returnStop, entranceRoute, roadMinutes }: { facility: ShoppingFeature; onClose: () => void; returnStop?: { id?: string; name: string }; entranceRoute?: EntranceRoute; roadMinutes?: number }) {
  const close = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const p = facility.properties;
  const presentation = p.release_presentation;
  const category = categoryOf(facility);
  const imported = p.verification_status === 'osm_unverified';
  const civic = p.verification_status === 'civic_unverified';
  const official = p.verification_status === 'official_current_listing';
  const medicalRegister = p.verification_status === 'medical_register_listing';
  const publicRegister = p.verification_status === 'public_register_listing';
  const foodRegister = p.verification_status === 'food_register_listing';
  const officialRegister = medicalRegister || publicRegister || foodRegister;
  const medical = category.group === 'medical';
  const mapLocationIssue = hasMapLocationIssue(facility);
  const isHaraFromHigashi1 = returnStop?.id === 'node/3508302364' && facility.id === 'official-mhlw-3522353142990';
  const routeNotice = entranceRoute && returnStop && <section className="soft-note" aria-label="バス停からの経路"><strong>バス停からの経路</strong><EntranceRouteNotice route={entranceRoute} stopName={returnStop.name} leadWithStairs={isHaraFromHigashi1} /></section>;
  useEffect(() => {
    const previous = document.activeElement;
    const element = panel.current;
    close.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (element?.contains(document.activeElement) || document.activeElement === document.body) {
        const target = previous instanceof HTMLElement && previous.isConnected ? previous : document.getElementById('place-search');
        target?.focus({ preventScroll: true });
      }
    };
  }, [onClose]);
  useEffect(() => {
    panel.current?.querySelector('.detail-body')?.scrollTo(0, 0);
    close.current?.focus({ preventScroll: true });
  }, [facility.id]);
  return <aside className="detail-drawer facility-drawer" data-facility-id={String(facility.id)} ref={panel} role="dialog" aria-labelledby="facility-title">
    <header className="detail-header">
      <div><p className="detail-eyebrow"><span className="category-symbol" style={{ background: category.color }}><FacilityIcon category={category.id} /></span>{category.name}</p><h2 id="facility-title">{p.name}</h2><p className="detail-subtitle">{p.city}</p></div>
      <button ref={close} className="icon-button" onClick={onClose} aria-label="施設の詳細を閉じる"><MapIcon name="close" /></button>
    </header>
    {returnStop && <button className="drawer-return" onClick={onClose}>← {returnStop.name}のバス停に戻る</button>}
    <div className="detail-body">
      {isHaraFromHigashi1 && routeNotice}
      {presentation && <section className="soft-note" aria-label="施設の表示・位置の案内">
        <p>{presentation.note}</p>
        {presentation.related && <p><a className="underline" href={'#kind=facility&id=' + encodeURIComponent(presentation.related.id)}>
          {presentation.group?.kind === 'site' ? presentation.related.name : '同じ施設のもう一つの登録位置を開く'}
        </a></p>}
        <details className="source-details"><summary>名称・表示の確認資料</summary>
          {presentation.originalName !== p.name && <p>元の表示名：{presentation.originalName}</p>}
          <ul>{presentation.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul>
        </details>
      </section>}
      {p.visitor_note && <section className="soft-note" aria-label="施設の表示注記">
        {entranceRoute?.scope === 'entrance' && !entranceRoute.provisional && p.visitor_note.label === '施設の代表点・入口未確認'
          ? <><strong>地図のピンは施設の代表点</strong><p>確認した入口は、バス停からの経路の終点です。</p></>
          : <><strong>{p.visitor_note.label}</strong><p>{p.visitor_note.note}</p></>}
        {p.visitor_note.original_name && <p>元の登録名：{p.visitor_note.original_name}</p>}
      </section>}
      {!isHaraFromHigashi1 && routeNotice}
      {!entranceRoute && returnStop && roadMinutes !== undefined && <section className="soft-note" aria-label="バス停からの徒歩時間"><strong>バス停からの徒歩時間</strong><p>{returnStop.name}から施設の近くの道路まで 約{roadMinutes}分</p><p>施設の入口までの区間は含みません。</p></section>}
      <FacilityGuidanceDetails review={p.guide_review} />
      {p.guide_review ? <details className="source-details"><summary>元の監査記録・位置の確認履歴</summary><p className="helper-text">以下は今回の案内判断より前の監査記録です。今回の案内範囲は上部をご覧ください。</p><FacilityAuditDetails review={p.audit_review} /><FacilityMapLocationNotice location={p.audit_review?.map_location} guidance={p.guide_review} /></details> : <><FacilityAuditDetails review={p.audit_review} /><FacilityMapLocationNotice location={p.audit_review?.map_location} /></>}
      <FacilityFreshnessDetails facility={facility} />
      <FacilityRegistryDetails review={p.registry_review} duplicateOf={p.duplicate_of} sourceLabel={medicalRegister ? '医療情報ネットの公開施設情報' : undefined} />
      {p.classification_review?.status === 'pending' && <p className="mb-3 text-xs text-amber-800">情報確認中</p>}
      <section className="facility-address"><h3>{mapLocationIssue ? '元データの所在地' : '所在地'}</h3><p>{p.official_address || p.address || '住所の登録なし'}</p>{mapLocationIssue && <p className="helper-text">元データの住所を表示しています。現施設点の住所を確認・反映した表示ではありません。</p>}</section>
      {(official || officialRegister) && p.location_verification && <p className="helper-text">位置の確認範囲：{p.location_verification}</p>}
      <VerifiedFacilityDetails review={p.purpose_review} />
      <VerifiedFacilityDetails review={dispensingContactReview(p.dispensing_contact)} dateLabel="取得日" />
      {(p.visitor_note || p.freshness_review || p.registry_review || p.audit_review?.operator_closure || p.audit_review?.school_closure) && (p.registered_details || p.civic_details) ? <details className="source-details"><summary>取込時点の登録情報（履歴）</summary><p className="helper-text">以下は元データ取得時点の番号・サービス等です。上記の照合後の現行情報とは限りません。</p><RegisteredDetails details={p.registered_details} civicSources={p.civic_sources} civicDetails={p.civic_details} /></details> : <RegisteredDetails details={p.registered_details} civicSources={p.civic_sources} civicDetails={p.civic_details} />}
      {!foodRegister && (p.official_url || p.website) && <a className="primary-link" href={p.official_url || p.website} target="_blank" rel="noreferrer">{medicalRegister ? '厚生労働省の掲載資料' : publicRegister ? '行政・運営者の施設案内' : imported || civic ? 'ウェブサイト' : '公式サイト'} <span aria-hidden="true">↗</span></a>}
      <SharePlace place={{ kind: 'facility', id: String(facility.id) }} />
      <details className="source-details"><summary>登録情報・確認状況</summary>
      {p.freshness_review && <p className="facility-status">元データの出典は下記のとおりです。更新した名称・種別・開閉店情報の確認範囲は、上部の「施設の変更確認」をご覧ください。</p>}
      {p.registry_review && <p className="facility-status">元データの出典は下記のとおりです。照合した公式資料の掲載情報と限界は、上部の確認結果をご覧ください。</p>}
      {official && <p className="facility-status">店舗公式案内を照合しました。開店日まで確認できた場合のみ上部に記載しています。位置は公式掲載または公式案内から辿った地図の代表点で、入口・徒歩到達性は未確認です。</p>}
      {imported && <p className="facility-status">{p.audit_review ? '元の位置・形状はOpenStreetMapの登録情報です。資料で確認できた範囲と未解決事項は上部の監査結果をご覧ください。' : p.registry_review ? '元の位置・形状はOpenStreetMapの登録情報です。名称・所在地の資料照合は上部に記載しています。現地での位置・入口・営業状況は未確認です。' : p.classification_review ? '出典を基にOpenStreetMapの登録情報を点検した記録です。確認した範囲は下記をご覧ください。現地での位置・入口・営業状況の確認はしていません。' : 'OpenStreetMapの登録情報です。名称・所在地・営業状況は個別に確認していません。'}</p>}
      {civic && <p className="facility-status">{p.audit_review ? '元の位置と登録履歴は自治体公開資料の情報です。確認範囲と未解決事項は上部の監査結果をご覧ください。' : p.registry_review ? '元の位置と登録履歴は自治体の公開一覧から取り込んでいます。公式資料で照合した名称・所在地・サービスと資料の日付は上部に記載しています。現地の開設状況・入口は未確認です。' : '自治体が公開した施設一覧を加工しています。公開元の時点の情報で、現在の開設状況・サービス・入口は個別に確認していません。'}</p>}
      {p.classification_review && <section className="soft-note"><strong>登録情報の点検{p.classification_review.status === 'pending' ? '・保留' : ''}</strong><p>{p.classification_review.note}</p>{p.classification_review.evidence_url && <a href={p.classification_review.evidence_url} target="_blank" rel="noreferrer">点検に用いた資料 ↗</a>}<p className="helper-text">点検日：{p.classification_review.checked_at}</p></section>}
      <p className="helper-text">{category.id === 'reference' ? '通常の施設分類には含めていない参考記録です。' : medical ? '診療内容・受付時間・処方箋の扱いは、施設へご確認ください。' : '営業時間・窓口やサービスの内容は、施設へご確認ください。'}</p>
      <div className="soft-note"><strong>地図上の位置について</strong><p>{mapLocationIssue ? '元データの登録位置・形状を表示しています。' : p.geometry_kind === 'representative_point' ? '施設の代表位置を表示しています。' : p.geometry_kind === 'facility_area' ? '施設の範囲を表示しています。' : '建物の形を表示しています。'}入口や、バス停から歩いて到達できることを確認した表示ではありません。</p></div>
        <dl><dt>名称・所在地の確認</dt><dd>{p.audit_review ? `${p.audit_review.checked_at}に上部記載の限定範囲を監査` : p.freshness_review ? `${p.freshness_review.checked_at}に上記の変更範囲のみ資料確認` : p.registry_review ? `${p.registry_review.checked_at}に公式資料の掲載範囲のみ照合。現況・入口は未確認` : p.purpose_review ? `${p.purpose_review.checked_at}に上記の範囲を公式資料で確認。位置・入口は未確認` : civic ? '自治体の公開一覧から取り込み・現況未確認' : imported ? '未確認（OSM登録情報を取り込み）' : p.verified_at}</dd><dt>{official ? '公式掲載の確認日' : imported || civic || officialRegister ? '取得元データの基準日時' : '位置データの更新日時'}</dt><dd>{officialRegister ? p.source : official ? '店舗公式情報' : civic ? '自治体オープンデータ' : 'OpenStreetMap'}（{p.source_timestamp}）</dd>{(imported || civic) && <><dt>取り込み日</dt><dd>{p.retrieved_at?.slice(0, 10)}</dd></>}</dl>
        {p.source_ids.map(id => /^(node|way|relation)\/\d+$/.test(id) && <a key={id} href={`https://www.openstreetmap.org/${id}`} target="_blank" rel="noreferrer">OSMの原情報 ↗</a>)}
        {p.registration_origin?.length && <div className="soft-note"><strong>元の登録に記載された出典・注記</strong>{p.registration_origin.map(note => <p key={note}>{note}</p>)}<p className="helper-text">OSMの取得元日時より古い資料が含まれます。</p></div>}
        {p.civic_sources?.map(s => <p key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title} ↗</a><br />{s.date}時点・{s.publisher}のデータを加工</p>)}
        {officialRegister ? <p className="helper-text">詳細に記載した資料を照合し、名称・所在地・代表位置を掲載しています。</p> : official ? <p className="helper-text">店舗公式案内から事実情報を記録しています。本文・画像を転載したものではありません。</p> : civic ? <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> : <p className="helper-text">© OpenStreetMap contributors / ODbL 1.0</p>}
      </details>
    </div>
  </aside>;
}
