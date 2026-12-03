import { useState } from 'react';
import type { ReportListItem } from '@oct/shared';
import { ChevronRight, FileChartColumn, Trash2 } from 'lucide-react';
import { useLocation, useSearch } from 'wouter';
import { ApiError } from '../../api/client';
import { useDb, useReports } from '../../data/DataContext';
import { removeReport } from '../../data/reports';
import { useT } from '../../i18n';
import { Badge } from '../../ui/Badge/Badge';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { List } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Delayed } from '../../ui/Skeleton/Skeleton';
import { useToast } from '../../ui/Toast/Toast';
import { useSwipeDelete } from '../../ui/useSwipeDelete';
import { useToday } from '../diary/useToday';
import { REPORTS_PATH, periodTitle } from './ReportScreen';
import { reportMode } from './period';
import './ReportList.css';

type ViewProps = {
  /** Newest first; undefined while loading. */
  reports?: ReportListItem[];
  /** Ids opened on this device: they open offline (ADR-0030 §5). */
  cached: ReadonlySet<number>;
  online: boolean;
  today: string;
  onOpen: (id: number) => void;
  onDelete: (report: ReportListItem) => void;
  onOpenWeek: () => void;
};

/** «My reports» (OCT-153 3.1–3.3): newest first, swipe or trash to delete. */
export function ReportListView({
  reports,
  cached,
  online,
  today,
  onOpen,
  onDelete,
  onOpenWeek,
}: ViewProps) {
  const { t } = useT();
  if (!reports)
    return online ? (
      <Delayed>
        <p role="status" className="report__loading">
          {t('common.loading')}
        </p>
      </Delayed>
    ) : (
      <ScreenState icon={<FileChartColumn />} title={t('offline.no_network')}>
        {t('report.list.offline')}
      </ScreenState>
    );
  if (!reports.length)
    return (
      <ScreenState
        icon={<FileChartColumn />}
        title={t('report.list.empty_title')}
        action={
          <Button variant="tonal" small onClick={onOpenWeek}>
            {t('report.list.open_week')}
          </Button>
        }
      >
        {t('report.list.empty_body')}
      </ScreenState>
    );
  return (
    <List
      footer={
        <>
          {t('report.list.note')}
          {online && (
            <span className="reports__swipe">
              {' '}
              {t('report.list.note_swipe')}
            </span>
          )}
        </>
      }
    >
      {reports.map((r) => (
        <ReportRow
          key={r.id}
          report={r}
          today={today}
          offline={!online && !cached.has(r.id)}
          onOpen={() => onOpen(r.id)}
          onDelete={online ? () => onDelete(r) : undefined}
        />
      ))}
    </List>
  );
}

function ReportRow({
  report,
  today,
  offline,
  onOpen,
  onDelete,
}: {
  report: ReportListItem;
  today: string;
  /** Never opened here and no connection: it can't open. */
  offline: boolean;
  onOpen: () => void;
  onDelete?: () => void;
}) {
  const { t, num, locale } = useT();
  const { offset, dragging, remove, bind, confirm } = useSwipeDelete(onDelete);
  const period = periodTitle(
    report.from,
    report.to,
    reportMode(report.from, report.to, today),
    locale,
  );
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  }).format(report.createdAt);
  const sub =
    report.status === 'pending'
      ? t('report.ai.generating')
      : offline
        ? t('report.list.need_network')
        : report.averageKcal === null
          ? date
          : t('report.list.row', {
              date,
              kcal: num(Math.round(report.averageKcal)),
            });
  return (
    <li
      className={`list__item list__item--action report-row${dragging ? ' report-row--dragging' : ''}${offset ? ' report-row--shifted' : ''}`}
      {...bind}
    >
      <button
        type="button"
        className="list-row list-row--icon list-row--interactive report-row__open"
        aria-disabled={offline || undefined}
        onClick={() => !offline && onOpen()}
      >
        <span className="list-row__icon">
          {report.status === 'pending' ? (
            <span className="button__spinner" aria-hidden="true" />
          ) : (
            <FileChartColumn aria-hidden="true" />
          )}
        </span>
        <span className="list-row__label">
          {period}
          <span className="list-row__description">{sub}</span>
          {report.stale && (
            <span className="report-row__badge">
              <Badge>{t('report.list.stale')}</Badge>
            </span>
          )}
        </span>
        <ChevronRight className="list-row__chevron" aria-hidden="true" />
      </button>
      {onDelete && (
        // Always in the DOM: VoiceOver and the keyboard reach it without a swipe.
        <button
          ref={remove}
          type="button"
          className="report-row__delete"
          aria-label={t('report.delete.label', { period })}
          onClick={confirm}
        >
          <Trash2 aria-hidden="true" />
          <span className="report-row__delete-text">
            {t('report.delete.confirm')}
          </span>
        </button>
      )}
    </li>
  );
}

/** `/reports`. */
export function ReportListScreen() {
  const { t, locale } = useT();
  const db = useDb();
  const online = useOnline();
  const today = useToday();
  const toast = useToast();
  const [, navigate] = useLocation();
  // Keeps «from» on the way to a report and back, so the list's back still leads to the profile.
  const from = new URLSearchParams(useSearch()).get('from');
  const { reports, cached, failed } = useReports();
  const [asking, setAsking] = useState<ReportListItem>();
  const askedPeriod =
    asking &&
    periodTitle(
      asking.from,
      asking.to,
      reportMode(asking.from, asking.to, today),
      locale,
    );
  return (
    <>
      <ReportListView
        reports={reports}
        cached={cached}
        online={online && !failed}
        today={today}
        onOpen={(id) =>
          navigate(`${REPORTS_PATH}/${id}${from ? `?from=${from}` : ''}`)
        }
        onDelete={setAsking}
        onOpenWeek={() => navigate('/week')}
      />
      <ConfirmDialog
        open={!!asking}
        title={t('report.delete.title', { period: askedPeriod ?? '' })}
        body={t('report.delete.body')}
        confirmLabel={t('report.delete.confirm')}
        onCancel={() => setAsking(undefined)}
        onConfirm={() => {
          const id = asking!.id;
          setAsking(undefined);
          removeReport(db, id).catch((err: unknown) =>
            toast({
              text: t(
                `errors.${err instanceof ApiError ? err.code : 'internal'}`,
              ),
            }),
          );
        }}
      />
    </>
  );
}
