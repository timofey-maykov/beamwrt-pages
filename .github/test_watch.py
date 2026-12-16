import unittest
from unittest.mock import patch
import watch as w

class Failover(unittest.TestCase):
    def case(self,source,mode,checks,dest):
        curr={k:dict(id=k,ttl=60) for k in source}
        with patch.object(w,"records",return_value=curr), patch.object(w,"healthy",side_effect=checks), patch.object(w.time,"sleep"), patch.object(w,"change") as change:
            try: w.main(mode)
            except RuntimeError:
                if min(checks)>=21: raise
            if dest: change.assert_called_once_with(curr,dest)
            else: change.assert_not_called()
    def test_routes(self):
        self.case(w.vps,"auto",[89,-1,-1,-1],w.pages)
        self.case(w.vps,"auto",[89,-1,88],None)
        self.case(w.vps,"auto",[-1,-1,-1,-1,-1],None)
        self.case(w.pages,"auto",[89,90,90,90],w.vps)
        self.case(w.pages,"auto",[89,90,-1],None)
        self.case(w.pages,"inspect",[89,89],None)
        self.case(w.vps,"pages",[-1,-1,90],None)
    def test_unknown(self):
        with patch.object(w,"api",return_value=[dict(name=w.host,type='A',content='192.0.2.1',proxied=False)]):
            self.assertRaises(ValueError,w.records)
    def test_batch(self):
        for src,dst in [(w.pages,w.vps),(w.vps,w.pages)]:
            rr=lambda ips:{k:dict(id=k,ttl=60) for k in ips}
            with patch.object(w,"records",return_value=rr(dst)),patch.object(w.time,"sleep"),patch.object(w,"api") as call:
                w.change(rr(src),dst)
                delta=call.call_args.args[1]
                self.assertEqual({r["id"] for r in delta["deletes"]},src)
                self.assertEqual({r["content"] for r in delta["posts"]},dst)
if __name__=="__main__": unittest.main()
