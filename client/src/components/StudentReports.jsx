import { useEffect, useState } from 'react';
import { ArrowUpRight, FileText } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useResource } from '../lib';
import { Empty, ErrorState, LinkButton, Loading, Tag } from './UI';

export default function StudentReports() {
  const [page, setPage] = useState(1);
  const { hash } = useLocation();
  const { data, loading, error, refresh } = useResource(`/attempts/reports?page=${page}`, 15000);
  useEffect(() => {
    if (hash === '#test-reports') document.getElementById('test-reports')?.scrollIntoView();
  }, [hash]);

  return (
    <section id="test-reports" className="card attempts-card mb-6" aria-labelledby="test-reports-heading">
      <div className="section-top">
        <div>
          <h2 id="test-reports-heading" className="text-lg">Generate report</h2>
          <p className="muted text-sm mt-1">Compare your answers with the correct answers for each assigned test.</p>
        </div>
        <span className="icon-tile sage"><FileText size={18} /></span>
      </div>
      {loading && <Loading />}
      {error && <ErrorState error={error} retry={refresh} />}
      {data && !error && (
        <>
          {data.reports.length ? (
            <div className="table-scroll">
              <table>
                <thead><tr><th>Assigned test</th><th>Submitted</th><th>Score</th><th>Report</th></tr></thead>
                <tbody>
                  {data.reports.map(report => (
                    <tr key={report.id}>
                      <td className="whitespace-normal min-w-40">
                        <span className="table-title">{report.title}</span>
                        {report.sentAt && <small><Tag tone="sage">Sent by your admin</Tag></small>}
                      </td>
                      <td><time dateTime={report.submittedAt}>{new Date(report.submittedAt).toLocaleString()}</time></td>
                      <td>{report.released ? `${report.score} / ${report.total}` : <Tag>Result pending</Tag>}</td>
                      <td>
                        <Link className="text-button" to={`/assigned-results/${report.id}`} state={{ fromReports: true }}>
                          {report.released ? 'Generate report' : 'Check result status'} <ArrowUpRight size={15} />
                          <span className="sr-only"> for {report.title}</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No submitted tests yet" action={<LinkButton to="/my-tests" secondary>Open My tests</LinkButton>}>
              Your assigned test attempts will appear here after submission.
            </Empty>
          )}
          {data.totalPages > 1 && (
            <nav className="flex items-center justify-end gap-3 py-3 text-sm" aria-label="Report pages">
              <button className="button secondary small-button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page} of {data.totalPages}</span>
              <button className="button secondary small-button" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
