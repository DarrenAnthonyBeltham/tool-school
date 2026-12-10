import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Tool School — Technical Playbooks & Creator-Verified Engineering Labs';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #09090b 0%, #18181b 60%, #1e1b4b 100%)',
          color: '#fafafa',
          padding: '64px',
          fontFamily: 'sans-serif'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '14px',
              background: '#4f46e5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '26px',
              fontWeight: 800,
              color: '#ffffff'
            }}
          >
            &gt;_
          </div>
          <div style={{ fontSize: '28px', fontWeight: 700 }}>Tool School</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '960px' }}>
          <div
            style={{
              fontSize: '56px',
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: '-0.03em'
            }}
          >
            Ship real systems, verify your skills, and earn proof-of-work credentials.
          </div>
          <div style={{ fontSize: '24px', color: '#a1a1aa' }}>
            Hands-on engineering labs · Creator review · Verifiable PDF certificates · Cited AI Tutor
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '20px',
            color: '#818cf8'
          }}
        >
          <div>toolschool.dev</div>
          <div>Free Starter Lab Available</div>
        </div>
      </div>
    ),
    { ...size }
  );
}
