import { ImageResponse } from 'next/og';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CertificateRecord } from '@/lib/api-types';

export const alt = 'Tool School Verified Certificate of Completion';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

interface VerifyCertificateResponse {
  verified: boolean;
  certificate: CertificateRecord;
}

export default async function CertificateOpenGraphImage({
  params
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const data = await apiPublicServerFetch<VerifyCertificateResponse>(
    `/api/certificates/${encodeURIComponent(code)}`
  ).catch(() => null);

  const cert = data?.certificate;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#fafafa',
          border: '18px solid #4f46e5',
          color: '#09090b',
          padding: '56px',
          fontFamily: 'sans-serif'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                background: '#4f46e5',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '22px',
                fontWeight: 800
              }}
            >
              &gt;_
            </div>
            <div style={{ fontSize: '26px', fontWeight: 700 }}>Tool School</div>
          </div>
          <div
            style={{
              background: '#ecfdf5',
              color: '#047857',
              borderRadius: '999px',
              padding: '8px 18px',
              fontSize: '18px',
              fontWeight: 700
            }}
          >
            VERIFIED CREDENTIAL
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: '14px'
          }}
        >
          <div style={{ fontSize: '18px', letterSpacing: '0.18em', color: '#4f46e5' }}>
            CERTIFICATE OF COMPLETION
          </div>
          <div style={{ fontSize: '52px', fontWeight: 800 }}>
            {cert ? cert.recipientName : 'Verified Learner'}
          </div>
          <div style={{ fontSize: '24px', color: '#52525b' }}>
            {cert ? cert.courseTitle : 'Tool School Engineering Playbook'}
          </div>
          {cert && (
            <div style={{ fontSize: '18px', color: '#3f3f46', marginTop: '8px' }}>
              {cert.completedChapters} Chapters · {cert.completedLabs} Creator-Verified Lab(s)
              {cert.averageQuizScore !== null ? ` · Avg Quiz ${cert.averageQuizScore}%` : ''}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '2px solid #e4e4e7',
            paddingTop: '20px',
            fontSize: '18px',
            color: '#52525b'
          }}
        >
          <div>Tool School Verification Registry</div>
          <div style={{ color: '#4f46e5', fontWeight: 700 }}>
            {cert ? cert.certificateCode : code.toUpperCase()}
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
