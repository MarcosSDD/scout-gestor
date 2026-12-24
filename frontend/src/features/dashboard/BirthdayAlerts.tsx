import CakeIcon from '@heroicons/react/24/outline/CakeIcon'
import { useId } from 'react'

import type { DashboardBirthdayAlert } from '../../api/dashboardApi'
import styles from './DashboardWidgets.module.css'

type BirthdayAlertsProps = {
  alerts: DashboardBirthdayAlert[]
}

export function BirthdayAlerts({ alerts }: BirthdayAlertsProps) {
  const titleId = useId()
  return (
    <article
      className={`home-card dashboard-alerts-card ${styles.card} ${styles.warning}`}
      aria-labelledby={titleId}
    >
      <div className={`dashboard-section-heading ${styles.sectionHeading}`}>
        <div className={styles.headingCopy}>
          <p className={`shell-panel-caption ${styles.caption}`}>Alertas</p>
          <h3 id={titleId} className={styles.sectionTitle}>Cumpleanos de la semana</h3>
        </div>
        <div className={styles.headingActions}>
          <span
            className={`dashboard-pill ${styles.count}`}
            aria-label={`${alerts.length} ${alerts.length === 1 ? 'cumpleaños próximo' : 'cumpleaños próximos'}`}
          >
            {alerts.length}
          </span>
          <span className={styles.icon} aria-hidden="true"><CakeIcon /></span>
        </div>
      </div>

      {alerts.length === 0 ? (
        <p className="dashboard-empty-text">No hay cumpleanos en los proximos 7 dias.</p>
      ) : (
        <ul className="dashboard-birthday-list">
          {alerts.map((alert) => (
            <li key={`${alert.tipo}-${alert.persona_id}`} className={styles.birthdayItem}>
              <span className={`dashboard-birthday-day ${styles.birthdayDay}`}>{formatDays(alert.dias_restantes)}</span>
              <div className={styles.birthdayPerson}>
                <strong>{alert.nombres} {alert.apellidos}</strong>
                <small>
                  {alert.tipo === 'BENEFICIARIO' ? 'Beneficiario' : 'Adulto'} · cumple {alert.edad_cumple} anos
                  {alert.unidad ? ` · ${alert.unidad.nombre}` : ''}
                </small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

function formatDays(days: number) {
  if (days === 0) {
    return 'Hoy'
  }

  if (days === 1) {
    return '1 dia'
  }

  return `${days} dias`
}
