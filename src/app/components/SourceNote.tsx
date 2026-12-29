import styles from './source.module.css';

export default function SourceNote() {
  return (
    <footer className={styles.note}>
      <p>
        Names come from Gaza’s Ministry of Health, published by{' '}
        <a href="https://data.techforpalestine.org/docs/killed-in-gaza/">Tech for Palestine</a>.
        They describe the list as an undercount: it leaves out people missing under the rubble
        and people who could not be identified. It does not cover the West Bank.
      </p>
      <p>
        Map outline from <a href="https://www.geoboundaries.org/">geoBoundaries</a>,{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, simplified.
      </p>
    </footer>
  );
}
