import { NEWS } from '@/lib/news';
import styles from './news.module.css';

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function News() {
  return (
    <section className={styles.news} aria-labelledby="news-heading">
      <h2 id="news-heading">The children in the news</h2>
      <p className={styles.intro}>
        Reports from the places she walked through. Figures are those given when each was
        published. Many include distressing details and pictures.
      </p>
      <div className={styles.places}>
        {NEWS.map(({ place, reports }) => (
          <section key={place}>
            <h3>{place}</h3>
            <ul>
              {reports.map(({ url, summary, source, date }) => (
                <li key={url}>
                  <a href={url}>{summary}</a>
                  <p>{source}, <time dateTime={date}>{dateFormat.format(new Date(date))}</time></p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}
