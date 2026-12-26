import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import '@fontsource-variable/dm-sans';
import './styles/base.css';
import './styles/harvest.css';
import './styles/sections.css';
import { Navigation } from './Navigation';
import { Enquiry } from './Enquiry';
import { HarvestStage } from './harvest/HarvestStage';
import { presentServices, useSiteData } from './site-data';
import { HeroCopy } from './sections/HeroCopy';
import { Journey } from './sections/Journey';
import { About, Stats } from './sections/About';
import { Services } from './sections/Services';
import { Showroom } from './sections/Showroom';
import { Process, Reasons } from './sections/Process';
import { Coverage } from './sections/Coverage';
import { Testimonials, Questions } from './sections/Voices';
import { Contact, ErpAccess } from './sections/Contact';
import { Footer } from './sections/Footer';

export default function Landing() {
  const { hash } = useLocation();
  const { data, status } = useSiteData();
  const services = useMemo(() => presentServices(data?.services), [data]);
  const [request, setRequest] = useState(null);
  const enquire = (index = 0, machine) => setRequest({ index, machine });
  const arrived = useRef(false);
  useEffect(() => {
    // Land on a shared link straight away; animate only moves within the page.
    const frame = requestAnimationFrame(() => {
      const behavior = arrived.current ? 'auto' : 'instant';
      arrived.current = true;
      if (hash)
        document.getElementById(hash.slice(1))?.scrollIntoView({ behavior });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  return (
    <MotionConfig reducedMotion="user">
      <div className="ag-site">
        <a className="ag-jump" href="#services">
          Skip to services
        </a>
        <Navigation />
        <main>
          <HarvestStage>
            <HeroCopy />
          </HarvestStage>
          <Journey enquire={enquire} services={services} />
          <About />
          <Services services={services} enquire={enquire} />
          <Showroom data={data} services={services} enquire={enquire} />
          <Process />
          <Coverage data={data} status={status} enquire={enquire} />
          <Reasons />
          <Stats data={data} />
          <Testimonials />
          <Questions />
          <Contact />
          <ErpAccess />
        </main>
        <Footer services={services} enquire={enquire} />
        {request && (
          <Enquiry
            services={services}
            index={request.index}
            machine={request.machine}
            close={() => setRequest(null)}
          />
        )}
      </div>
    </MotionConfig>
  );
}
