"""Pure harness math checks only — no browser, app, GPU, or physical measurements."""
import unittest
from v09_stability_qa import (
    marker_time,clock_compare,interval_summary,leak_series,MiB,mode_retirement,active_context_ids,range_text,
)
def mem(v, *, nodes=1000, handles=10, contexts=1, unavailable=False):
    return {
        "forcedGc":True,"gcResult":{},
        "heapUsage":{} if unavailable else {"usedSize":v*MiB},
        "domCounters":{"nodes":nodes,"documents":1,"jsEventListeners":200},
        "productGlHandleEstimate":{"texture":handles},"nativeCoreHandleCoverage":True,
        "activeConnectedProductGlContexts":contexts,
        "reachableDetachedUnlostGlContexts":0,
        "nativeProbe":{"overflowContexts":0,"overflowAudio":0},
    }

def clock_sample(time_sec=4.0,output_error_ms=15,available=True,read_ms=2):
    width=960
    center=(160+(time_sec-1)*200)*width/1920
    # Synthetic sample for verifier arithmetic, NOT actual native observations.
    reference=time_sec-output_error_ms/1000
    b={"available":True,"unitRate":True,"loop":False,"sourceId":1,
       "logicalMediaTime":reference-.001,"outputEstimateAvailable":available,
       "estimatedAudibleMediaTime":reference-.001 if available else None,"startBracketMs":2}
    a={**b,"logicalMediaTime":reference+.001,
       "estimatedAudibleMediaTime":reference+.001 if available else None}
    return {"width":width,"height":540,"markerCentroid":center,"markerPixelCount":80,"countBefore":1,
            "countAfter":1,"ready":"true","hidden":False,"readWallMs":read_ms,"beforeClock":b,"afterClock":a}


def mock_native_context(*, connected=False, reachable=True, lost=False, handles=4):
    # Synthetic disposition records exercise the verifier, not any actual GPU.
    return {"id":1,"connected":connected,"reachable":reachable,"contextLost":lost,
            "canvasTestId":"live-canvas","lostSeen":int(lost is True),"created":{"texture":4},
            "deleted":{"texture":4-handles},"liveEstimate":{"texture":handles},
            "invalidatedOnLoss":{"texture":0}}

def mock_native_snapshot(*contexts, weak=True, overflow=0):
    return {"contextRecords":list(contexts),"weakRefSupported":weak,"overflowContexts":overflow}

class MathTests(unittest.TestCase):
    def test_range_input_decimal_canonicalization(self):
        self.assertEqual(range_text(2.1+.7*3),"4.2")
        self.assertEqual(range_text(2.1),"2.1")
        self.assertEqual(range_text(0.0),"0")
        self.assertEqual(range_text(3.123),"3.123")
    def test_marker_centroid_linear(self):
        self.assertAlmostEqual(marker_time(clock_sample(4.5)),4.5)
        self.assertIsNone(marker_time({"markerCentroid":None}))
    def test_estimate_inside_target_with_uncertainty(self):
        r=clock_compare([clock_sample(output_error_ms=15)]*18,9,"calculation")
        self.assertIs(r["passed"],True)
        self.assertAlmostEqual(r["rawMaxAbsEstimateErrorMs"],15)
        self.assertLessEqual(r["maxEstimateErrorWithUncertaintyMs"],80)
        self.assertEqual(r["physicalSpeakerDisplaySync"],"UNVERIFIED")
    def test_uncertainty_ambiguous_does_not_pass(self):
        r=clock_compare([clock_sample(output_error_ms=76)]*18,9,"calculation")
        self.assertIsNone(r["passed"])
        self.assertGreater(r["maxEstimateErrorWithUncertaintyMs"],80)
    def test_definite_estimate_breach(self):
        r=clock_compare([clock_sample(output_error_ms=105)]*18,9,"calculation")
        self.assertIs(r["passed"],False)
        self.assertEqual(r["definiteEstimateBreaches"],18)
    def test_missing_output_estimates_and_short_samples(self):
        for rows in ([clock_sample(available=False)]*18,[clock_sample()]*5,[clock_sample(read_ms=55)]*18):
            self.assertIsNone(clock_compare(rows,9,"calculation")["passed"])
    def test_delivered_interval_low_inverse_not_physical(self):
        x=interval_summary([0,10,20,50])
        self.assertAlmostEqual(x["meanMs"],50/3)
        self.assertAlmostEqual(x["low1PercentInverseMs"],1000/30)
        self.assertEqual(x["intervalCount"],3)
    def test_matched_flat_memory(self):
        r=leak_series([mem(100),mem(102),mem(104),mem(101),mem(103)])
        self.assertIs(r["passed"],True)
        self.assertEqual(r["physicalGpuMemory"],"UNVERIFIED")
    def test_sustained_growth_investigation_gate(self):
        self.assertIs(leak_series([mem(100),mem(110),mem(135),mem(150),mem(175)])["passed"],False)
    def test_large_cache_step_not_assumed_pass(self):
        self.assertIsNone(leak_series([mem(100),mem(160),mem(161),mem(160),mem(161)])["passed"])
    def test_missing_measurement_not_assumed_pass(self):
        self.assertIsNone(leak_series([mem(100),mem(101,unavailable=True),mem(101),mem(100)])["passed"])

    def test_old_mode_context_weakly_unreachable_or_lost(self):
        for row in (mock_native_context(reachable=False,lost=None,connected=None),
                    mock_native_context(lost=True)):
            self.assertIs(mode_retirement(1,mock_native_snapshot(row),after_gc=True)["passed"],True)
    def test_old_mode_context_still_attached_fails(self):
        row=mock_native_context(connected=True)
        self.assertIs(mode_retirement(1,mock_native_snapshot(row))["passed"],False)
    def test_old_mode_context_retained_handles_before_vs_after_gc(self):
        snap=mock_native_snapshot(mock_native_context())
        self.assertIsNone(mode_retirement(1,snap)["passed"])
        self.assertIs(mode_retirement(1,snap,after_gc=True)["passed"],False)
    def test_old_mode_context_no_handles_not_physical_disposal_proof(self):
        self.assertIsNone(mode_retirement(1,mock_native_snapshot(mock_native_context(handles=0)),after_gc=True)["passed"])
    def test_old_mode_context_missing_instrumentation_not_pass(self):
        row=mock_native_context(connected=True)
        self.assertIsNone(mode_retirement(1,mock_native_snapshot(row,weak=False))["passed"])
        self.assertIsNone(mode_retirement(1,mock_native_snapshot(row,overflow=1))["passed"])
        self.assertIsNone(mode_retirement(2,mock_native_snapshot(row))["passed"])
        self.assertIsNone(active_context_ids(mock_native_snapshot(row,weak=False)))
    def test_connected_native_product_context_identity(self):
        self.assertEqual(active_context_ids(mock_native_snapshot(mock_native_context(connected=True),
            {**mock_native_context(), "id":2},
            {**mock_native_context(connected=True),"id":3,"canvasTestId":"another-canvas"},
            {**mock_native_context(connected=True,lost=True),"id":4})),[1])

if __name__=="__main__":unittest.main()
