"""Deterministic rear-layer and subdivision regression tests."""
import unittest
from PIL import Image, ImageDraw
import quadtree_drift as d

class DriftTests(unittest.TestCase):
    def test_closed_children_exact_parent_footprint(self):
        for size in (12,27.5,64,73.7):
            for cx in (72,72.3,72.5):
                a=Image.new('RGBA',(150,150));b=a.copy()
                d.square(ImageDraw.Draw(a),cx,73.2,size,d.PALETTE[0],.3)
                d.cell(ImageDraw.Draw(b),cx,73.2,size,d.PALETTE[0],0,0,0,.3)
                self.assertEqual(a.tobytes(),b.tobytes())
    def test_deterministic_seek_and_protected_title(self):
        boxes=[('shot',dict(x=100,y=150,width=250,height=140))]
        a=d.background((768,432),boxes,2.5,protect_top=50)
        d.background((768,432),boxes,7.4)
        b=d.background((768,432),boxes,2.5,protect_top=50)
        self.assertEqual(a.tobytes(),b.tobytes())
        self.assertIsNone(a.crop((0,0,768,50)).getbbox())
        self.assertGreater(a.getchannel('A').getextrema()[1],0)
        self.assertLess(a.getchannel('A').getextrema()[1],145)
        self.assertNotEqual(a.tobytes(),d.background((768,432),boxes,3.4,protect_top=50).tobytes())
    def test_empty_and_outside(self):
        a=d.background((640,360),[],0)
        b=d.background((640,360),[('off',dict(x=-100,y=0,width=30,height=40))],0)
        self.assertEqual(a.tobytes(),b.tobytes())
    def test_disabled_opacity(self):
        a=d.background((320,180),[('a',dict(x=50,y=70,width=100,height=50))],1,opacity=0)
        self.assertIsNone(a.getbbox())
if __name__=='__main__':unittest.main()
